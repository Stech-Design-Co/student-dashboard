"""Passkeys, with the webauthn package doing all the checking. The routes are listed in README.md.

The device must keep the passkey itself (so no username is needed) and check who holds it (face, finger or PIN).
It signs you in, and stands in for the password where login.py takes a Proof.
"""
import hashlib
import hmac
import secrets
import sqlite3
import threading
import time
from typing import NamedTuple
from urllib.parse import urlsplit

from fastapi import APIRouter, Request
from pydantic import Field
from webauthn import base64url_to_bytes, generate_authentication_options, generate_registration_options, verify_authentication_response, verify_registration_response
from webauthn.helpers import bytes_to_base64url, options_to_json_dict
from webauthn.helpers.structs import AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor, ResidentKeyRequirement, UserVerificationRequirement

import login
import store
from login import Answer, Body, open_to_all, stop

routes = APIRouter()
EACH = 5  # challenges open at once for one person
LASTS = 300  # seconds a challenge can be answered
MOST = 10_000  # challenges kept of each sort
MAX_ID = 1023  # bytes; the longest passkey id the standard allows


def relying_party() -> tuple[str, str]:
    """The name passkeys belong to, and the page's origin as a browser writes it. Both from login.URL, never the request."""
    parts = urlsplit(login.URL)
    port = "" if parts.port in (None, {"http": 80, "https": 443}[parts.scheme]) else f":{parts.port}"
    host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
    return parts.hostname, f"{parts.scheme}://{host}{port}"


class Challenges:
    """Each works once, for LASTS seconds, for whoever it was made for. In memory: a restart forgets them."""

    def __init__(self):
        self.lock, self.of = threading.Lock(), {}

    def put(self, challenge: bytes, owner: int) -> str:
        key = secrets.token_urlsafe(16)
        with self.lock:
            its = [k for k, (_, who, _) in self.of.items() if who == owner]
            if len(its) >= EACH:  # one person can't push out another's
                del self.of[its[0]]
            if len(self.of) >= MOST:
                del self.of[next(iter(self.of))]  # the oldest
            self.of[key] = challenge, owner, time.monotonic() + LASTS
        return key

    def take(self, key: str, owner: int) -> bytes | None:
        with self.lock:
            challenge, its, ends = self.of.get(key, (None, None, 0.0))
            if its != owner:
                return None
            self.of.pop(key, None)
        return challenge if ends > time.monotonic() else None


class Questions:
    """Challenges for whoever asks, before anybody is signed in. None is kept, so asking over and over pushes nobody's out: the id says until
    when it holds, and only this server can work out the challenge that belongs to it. Each works once, for LASTS seconds. A restart ends them all."""

    def __init__(self):
        self.lock, self.key, self.began, self.used = threading.Lock(), secrets.token_bytes(32), time.monotonic(), {}

    def _now(self) -> float:
        return time.monotonic() - self.began

    def ask(self) -> tuple[str, bytes]:
        id = f"{int(self._now()) + LASTS}.{secrets.token_urlsafe(16)}"
        return id, self._of(id)

    def _of(self, id: str) -> bytes:
        return hmac.new(self.key, id.encode("utf-8", "replace"), hashlib.sha256).digest()

    def challenge(self, id: str) -> bytes | None:
        ends = id.partition(".")[0]
        return self._of(id) if ends.isascii() and ends.isdigit() and int(ends) > self._now() else None

    def once(self, id: str) -> bool:
        """After its answer held: the first time only. Just those are remembered, until they end, so only who has a passkey adds any."""
        with self.lock:
            self.used = {i: ends for i, ends in self.used.items() if ends > self._now()}
            if id in self.used:
                return False
            self.used[id] = int(id.partition(".")[0])
        return True


# Apart, so that none can be used in another's place.
making, signing, confirming = Challenges(), Questions(), Challenges()


class New(Body):
    password: str = login.Password


class Add(Answer):
    name: str = Field(min_length=1, max_length=200)


@routes.post("/api/passkeys/new")
def new_passkey(body: New, request: Request):
    user = request.state.user
    login.confirm(user, body)
    with store.db() as con:
        me = login.person(con, user)
        have = [PublicKeyCredentialDescriptor(id=i) for (i,) in con.execute("SELECT id FROM passkeys WHERE user_id = ?", (user,))]
    options = generate_registration_options(
        rp_id=relying_party()[0], rp_name="Dashboard", user_name=me["username"], user_id=me["id"].encode(), exclude_credentials=have,
        authenticator_selection=AuthenticatorSelectionCriteria(resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.REQUIRED))
    return {"id": making.put(options.challenge, user), "options": options_to_json_dict(options)}


@routes.post("/api/passkeys")
def add_passkey(body: Add, request: Request):
    user = request.state.user
    name = login.named(body.name)
    challenge = making.take(body.id, user)
    if not challenge:
        raise stop(422, "that took too long; try again")
    rp, origin = relying_party()
    try:
        made = verify_registration_response(credential=body.credential, expected_challenge=challenge, expected_rp_id=rp, expected_origin=origin, require_user_verification=True)
    except Exception:  # whatever is wrong with what was sent
        raise stop(422, "that passkey could not be checked") from None
    if len(made.credential_id) > MAX_ID:
        raise stop(422, "that passkey could not be checked")
    try:
        with store.db() as con:
            login.still_in(con, request)
            con.execute("INSERT INTO passkeys (id, user_id, public_key, count, name, made) VALUES (?, ?, ?, ?, ?, ?)",
                        (made.credential_id, user, made.credential_public_key, made.sign_count, name, int(time.time())))
    except sqlite3.IntegrityError:
        raise stop(409, "that passkey is added already") from None
    return login.account(request)


@routes.delete("/api/passkeys/{id}")
def remove_passkey(id: str, request: Request):
    with store.db() as con:
        mine = [i for (i,) in con.execute("SELECT id FROM passkeys WHERE user_id = ?", (request.state.user,)) if bytes_to_base64url(i) == id]
        if not mine:
            raise stop(404, "no such passkey")
        con.execute("DELETE FROM passkeys WHERE id = ? AND user_id = ?", (mine[0], request.state.user))
    return login.account(request)


class Used(NamedTuple):
    """A passkey whose answer held, and what to write about it."""
    user: int
    id: bytes
    count: int  # as it was
    new: int


def checked(challenge: bytes | None, credential: dict, owner: int | None = None) -> Used | None:
    """The passkey that answered this challenge, if all of it holds: its signature, this dashboard's address, face, finger or PIN,
    a count that went up, and, with an owner, that it is theirs. None whatever was wrong."""
    try:
        key = base64url_to_bytes(credential["rawId"])
    except Exception:  # whatever is wrong with what was sent
        return None
    with store.db() as con:
        row = con.execute("SELECT p.user_id, p.public_key, p.count, u.tag FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.id = ?", (key,)).fetchone()
    if not challenge or not row:
        return None
    user, public_key, count, tag = row
    if owner is not None and user != owner:
        return None
    rp, origin = relying_party()
    try:
        answer = verify_authentication_response(credential=credential, expected_challenge=challenge, expected_rp_id=rp, expected_origin=origin,
                                                credential_public_key=public_key, credential_current_sign_count=count, require_user_verification=True)
        handle = credential["response"].get("userHandle")  # whom the device thinks it is, when it says
        if handle is not None and base64url_to_bytes(handle) != tag.encode():
            return None
    except Exception:
        return None
    return Used(user, key, count, answer.new_sign_count)


def keep(con: sqlite3.Connection, used: Used) -> bool:
    """Writes that it was used. False: removed, or used by someone else, while we were checking."""
    return con.execute("UPDATE passkeys SET count = ?, used = ? WHERE id = ? AND count = ?", (used.new, int(time.time()), used.id, used.count)).rowcount == 1


def confirm(user: int, answer: Answer) -> Used:
    """One try at a passkey instead of the password (login.confirm). Counted apart from the password's tries: what fails here never
    keeps you from your password, and what holds here never gives anyone more tries at it."""
    login.tries.start(("passkey", user))
    used = checked(confirming.take(answer.id, user), answer.credential, user)
    if not used:
        raise stop(403, "that passkey didn't work")
    login.tries.right(("passkey", user))
    return used


@routes.post("/api/passkeys/confirm")
def ask_to_confirm(request: Request):
    """A challenge for one change of this person's that their passkey approves instead of the password."""
    user = request.state.user
    with store.db() as con:
        have = [PublicKeyCredentialDescriptor(id=i) for (i,) in con.execute("SELECT id FROM passkeys WHERE user_id = ?", (user,))]
    if not have:
        raise stop(404, "you have no passkey")
    options = generate_authentication_options(rp_id=relying_party()[0], allow_credentials=have, user_verification=UserVerificationRequirement.REQUIRED)
    return {"id": confirming.put(options.challenge, user), "options": options_to_json_dict(options)}


@routes.post("/api/passkeys/ask")
@open_to_all
def ask_to_sign_in():
    id, challenge = signing.ask()
    options = generate_authentication_options(rp_id=relying_party()[0], challenge=challenge, user_verification=UserVerificationRequirement.REQUIRED)
    return {"id": id, "options": options_to_json_dict(options)}


@routes.post("/api/passkeys/sign-in")
@open_to_all
def sign_in(body: Answer, request: Request):
    refused = stop(401, "that passkey didn't work")  # the same whatever was wrong
    used = checked(signing.challenge(body.id), body.credential)
    if not used or not signing.once(body.id):
        raise refused
    with store.db() as con:
        if not keep(con, used):
            raise refused  # nothing is written and nobody is signed in
        return login.signed_in(con, used.user, request)

"""Passkeys, with the webauthn package doing all the checking. The routes are listed in README.md.

The device must keep the passkey itself (so no username is needed) and check who holds it (face, finger or PIN).
"""
import secrets
import sqlite3
import threading
import time
from urllib.parse import urlsplit

from fastapi import APIRouter, Request
from pydantic import Field
from webauthn import base64url_to_bytes, generate_authentication_options, generate_registration_options, verify_authentication_response, verify_registration_response
from webauthn.helpers import bytes_to_base64url, options_to_json_dict
from webauthn.helpers.structs import AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor, ResidentKeyRequirement, UserVerificationRequirement

import login
import store
from login import Body, open_to_all, stop

routes = APIRouter()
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

    def put(self, challenge: bytes, owner: int | None) -> str:
        key = secrets.token_urlsafe(16)
        with self.lock:
            if len(self.of) >= MOST:
                del self.of[next(iter(self.of))]  # the oldest
            self.of[key] = challenge, owner, time.monotonic() + LASTS
        return key

    def take(self, key: str, owner: int | None) -> bytes | None:
        with self.lock:
            challenge, its, ends = self.of.get(key, (None, None, 0.0))
            if its != owner:
                return None
            self.of.pop(key, None)
        return challenge if ends > time.monotonic() else None


# Apart, so that a stranger asking to sign in over and over can't push out one that is being made.
making, signing = Challenges(), Challenges()


class New(Body):
    password: str = login.Password


class Answer(Body):
    id: str = Field(min_length=1, max_length=100)
    credential: dict


class Add(Answer):
    name: str = Field(min_length=1, max_length=200)


@routes.post("/api/passkeys/new")
def new_passkey(body: New, request: Request):
    user = request.state.user
    login.confirm(user, body.password)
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


@routes.post("/api/passkeys/ask")
@open_to_all
def ask_to_sign_in():
    options = generate_authentication_options(rp_id=relying_party()[0], user_verification=UserVerificationRequirement.REQUIRED)
    return {"id": signing.put(options.challenge, None), "options": options_to_json_dict(options)}


@routes.post("/api/passkeys/sign-in")
@open_to_all
def sign_in(body: Answer, request: Request):
    refused = stop(401, "that passkey didn't work")  # the same whatever was wrong
    challenge = signing.take(body.id, None)
    if not challenge:
        raise refused
    try:
        key = base64url_to_bytes(body.credential["rawId"])
    except Exception:
        raise refused from None
    with store.db() as con:
        row = con.execute("SELECT p.user_id, p.public_key, p.count, u.tag FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.id = ?", (key,)).fetchone()
    if not row:
        raise refused
    user, public_key, count, tag = row
    rp, origin = relying_party()
    try:
        checked = verify_authentication_response(credential=body.credential, expected_challenge=challenge, expected_rp_id=rp, expected_origin=origin,
                                                 credential_public_key=public_key, credential_current_sign_count=count, require_user_verification=True)
        handle = body.credential["response"].get("userHandle")  # whom the device thinks it is, when it says
        if handle is not None and base64url_to_bytes(handle) != tag.encode():
            raise refused
    except Exception:
        raise refused from None
    with store.db() as con:
        # Removed, or used by someone else, while we were checking: then nothing is written and nobody is signed in.
        if not con.execute("UPDATE passkeys SET count = ?, used = ? WHERE id = ? AND count = ?", (checked.new_sign_count, int(time.time()), key, count)).rowcount:
            raise refused
        return login.signed_in(con, user, request)

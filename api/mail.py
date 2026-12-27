"""Sending mail with Python's own library. Off until SMTP_HOST and SMTP_FROM are set (the settings are read each time).

Only ever encrypted: port 465 is TLS from the start, any other port must do STARTTLS. Certificates are checked.
"""
import logging
import os
import re
import smtplib
import ssl
import threading
from email.message import EmailMessage
from email.utils import formatdate

ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
# Plain addresses only: no spaces, line breaks, commas or brackets, so nothing can add a header or a second reader.
ADDRESS = re.compile(rf"{ATOM}(\.{ATOM})*@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*")

running: set[threading.Thread] = set()
room = threading.BoundedSemaphore(20)  # jobs at once; more are dropped, so a flood can't pile up threads


def on() -> bool:
    return bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_FROM"))


def valid(address: str) -> bool:
    # "=?" starts an encoded word, which the header reader would turn into something else.
    return len(address) <= 254 and "=?" not in address and ADDRESS.fullmatch(address) is not None


def send(to: str, subject: str, text: str) -> None:
    message = EmailMessage()
    message["From"], message["To"], message["Subject"], message["Date"] = os.environ["SMTP_FROM"], to, subject, formatdate()
    message.set_content(text)
    host, port = os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT") or 587)
    checked = ssl.create_default_context()
    with smtplib.SMTP_SSL(host, port, timeout=20, context=checked) if port == 465 else smtplib.SMTP(host, port, timeout=20) as server:
        if port != 465:
            server.starttls(context=checked)  # raises if the server can't: nothing is ever sent in the clear
        if os.environ.get("SMTP_USER"):
            server.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASSWORD", ""))
        server.send_message(message, to_addrs=[to])


def later(job) -> None:
    """Runs it in the background, so an answer takes as long whether or not a mail goes out."""
    if not room.acquire(blocking=False):
        return

    def work():
        try:
            job()
        except Exception as e:  # the kind of error only: its message can hold the address
            logging.getLogger("uvicorn.error").error("email: a message could not be sent (%s)", type(e).__name__)
        finally:
            room.release()
            running.discard(thread)

    thread = threading.Thread(target=work, daemon=True)
    running.add(thread)
    thread.start()

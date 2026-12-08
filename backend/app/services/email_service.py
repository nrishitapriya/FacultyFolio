from email.message import EmailMessage
import logging
import smtplib

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def get_missing_smtp_keys() -> list[str]:
    """Return required SMTP environment variable names that are currently unset."""
    settings = get_settings()
    missing: list[str] = []
    if not settings.smtp_host.strip():
        missing.append("SMTP_HOST")
    if not settings.smtp_from_email.strip():
        missing.append("SMTP_FROM_EMAIL")
    return missing


def send_password_reset_email(
    recipient_email: str,
    full_name: str,
    reset_url: str,
    expire_minutes: int,
) -> bool:
    """Send a password reset link using configured SMTP settings.

    Returns True when delivered, or False when SMTP is not configured.
    """
    settings = get_settings()
    if not settings.is_smtp_configured:
        logger.warning(
            "Password reset requested, but SMTP is not configured (%s).",
            ", ".join(get_missing_smtp_keys()),
        )
        return False

    msg = EmailMessage()
    msg["Subject"] = "FacultyFolio — Password Reset Request"
    msg["From"] = settings.smtp_from_email.strip()
    msg["To"] = recipient_email
    msg.set_content(
        "\n".join(
            [
                f"Hello {full_name},",
                "",
                "We received a request to reset your FacultyFolio password.",
                f"Open this link within {expire_minutes} minutes to set a new password:",
                "",
                reset_url,
                "",
                "If you did not request a password reset, you can safely ignore this email.",
            ]
        )
    )

    with smtplib.SMTP(settings.smtp_host.strip(), settings.smtp_port, timeout=15) as server:
        if settings.smtp_use_tls:
            server.starttls()
        if settings.smtp_username.strip() and settings.smtp_password:
            server.login(settings.smtp_username.strip(), settings.smtp_password)
        server.send_message(msg)

    return True

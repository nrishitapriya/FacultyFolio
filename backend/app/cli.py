import argparse
import getpass
import sys
from sqlalchemy import func

from app.core.security import hash_password
from app.db.session import SessionLocal, init_db
from app.models.user import User, UserRole


def create_admin_command(args: argparse.Namespace) -> int:
    """Create an initial ADMIN account interactively or via CLI flags."""
    init_db()
    email = args.email.strip().lower()
    full_name = args.name.strip()
    if not email or "@" not in email:
        print("Error: Provide a valid email address.", file=sys.stderr)
        return 1
    if not full_name:
        print("Error: Full name cannot be empty.", file=sys.stderr)
        return 1

    password = args.password
    if not password:
        password = getpass.getpass("Admin password (min 8 characters): ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            print("Error: Passwords do not match.", file=sys.stderr)
            return 1

    if len(password) < 8:
        print("Error: Password must be at least 8 characters.", file=sys.stderr)
        return 1

    db = SessionLocal()
    try:
        existing = db.query(User).filter(func.lower(User.email) == email).first()
        if existing is not None:
            print(f"Error: User with email '{email}' already exists.", file=sys.stderr)
            return 1

        admin = User(
            full_name=full_name,
            email=email,
            password_hash=hash_password(password),
            role=UserRole.ADMIN.value,
            department=None,
            faculty_id=None,
            is_active=True,
        )
        db.add(admin)
        db.commit()
        print(f"Created ADMIN account: {admin.email} (id={admin.id})")
        return 0
    finally:
        db.close()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Administrative CLI for Individual Faculty Development Summary."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    admin_parser = subparsers.add_parser(
        "create-admin", help="Create an initial ADMIN account."
    )
    admin_parser.add_argument("--email", required=True, help="Admin login email")
    admin_parser.add_argument(
        "--name", default="System Administrator", help="Admin full name"
    )
    admin_parser.add_argument(
        "--password",
        default=None,
        help="Optional password (omit to enter securely without echoing)",
    )
    admin_parser.set_defaults(func=create_admin_command)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())

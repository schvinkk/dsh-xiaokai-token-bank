import hashlib
import secrets
from datetime import datetime
from typing import Optional, Tuple

from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.models import ApiKey, User


pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return pwd_context.verify(plain, hashed)
    except ValueError:
        return False


def generate_api_key() -> Tuple[str, str, str]:
    plain = "sk_proxy_" + secrets.token_urlsafe(32)
    prefix = plain[:12]
    key_hash = hashlib.sha256(plain.encode()).hexdigest()
    return plain, key_hash, prefix


def get_user_by_username(db: Session, username: str) -> Optional[User]:
    return db.query(User).filter(User.username == username).first()


def get_user_by_email(db: Session, email: str) -> Optional[User]:
    return db.query(User).filter(User.email == email).first()


def create_user(
    db: Session, username: str, email: str, password: str
) -> Tuple[User, str, str]:
    user = User(
        username=username,
        email=email,
        password_hash=hash_password(password),
    )
    db.add(user)
    db.flush()
    plain, key_hash, prefix = generate_api_key()
    key = ApiKey(user_id=user.id, key_hash=key_hash, prefix=prefix, name="default")
    db.add(key)
    db.commit()
    db.refresh(user)
    return user, plain, prefix


def authenticate_user(db: Session, username: str, password: str) -> Optional[User]:
    user = get_user_by_username(db, username)
    if not user:
        return None
    if not verify_password(password, user.password_hash):
        return None
    return user


def verify_api_key(db: Session, api_key: str) -> Optional[ApiKey]:
    key_hash = hashlib.sha256(api_key.encode()).hexdigest()
    key = (
        db.query(ApiKey)
        .filter(ApiKey.key_hash == key_hash, ApiKey.is_active == True)  # noqa: E712
        .first()
    )
    if key:
        key.last_used = datetime.utcnow()
        db.commit()
    return key

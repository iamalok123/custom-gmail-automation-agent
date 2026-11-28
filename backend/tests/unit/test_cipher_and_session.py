import pytest
from cryptography.fernet import Fernet

from app.adapters.crypto.fernet_cipher import FernetTokenCipher
from app.adapters.crypto.session import SessionManager
from app.domain.exceptions import TokenCipherError


def test_fernet_cipher_encrypt_decrypt_roundtrip() -> None:
    key = Fernet.generate_key().decode("utf-8")
    cipher = FernetTokenCipher(key)

    secret = "ya29.super-secret-oauth-refresh-token"
    encrypted = cipher.encrypt(secret)

    assert encrypted != secret
    assert cipher.decrypt(encrypted) == secret


def test_fernet_cipher_rejects_wrong_key_or_empty_key() -> None:
    with pytest.raises(TokenCipherError):
        FernetTokenCipher("")

    cipher_a = FernetTokenCipher(Fernet.generate_key().decode("utf-8"))
    cipher_b = FernetTokenCipher(Fernet.generate_key().decode("utf-8"))
    encrypted = cipher_a.encrypt("secret-token")

    with pytest.raises(TokenCipherError):
        cipher_b.decrypt(encrypted)


def test_session_manager_signs_and_rejects_tampering() -> None:
    manager = SessionManager("super-secret-key-with-more-than-32-characters")
    token = manager.create_session_token("user-123", "owner@company.com")

    decoded = manager.verify_session_token(token, max_age_seconds=3600)
    assert decoded == {"user_id": "user-123", "email": "owner@company.com", "token_version": 1}

    assert manager.verify_session_token(token + "tampered", max_age_seconds=3600) is None

    oauth_token = manager.create_oauth_state_token("state-abc", "verifier-xyz")
    assert manager.verify_oauth_state_token(oauth_token) == {
        "state": "state-abc",
        "code_verifier": "verifier-xyz",
    }

    exchange_code = manager.create_exchange_code("user-123", "owner@company.com")
    consumed = manager.consume_exchange_code(exchange_code)
    assert consumed is not None
    assert consumed["user_id"] == "user-123"
    assert consumed["email"] == "owner@company.com"
    assert consumed["nonce"]
    # Single-use replay must be rejected.
    assert manager.consume_exchange_code(exchange_code) is None

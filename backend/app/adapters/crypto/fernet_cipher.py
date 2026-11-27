from cryptography.fernet import Fernet, InvalidToken

from app.domain.exceptions import TokenCipherError


class FernetTokenCipher:
    """Symmetric Fernet (AES-128-CBC + HMAC-SHA256) cipher for OAuth tokens."""

    def __init__(self, encryption_key: str) -> None:
        if not encryption_key:
            raise TokenCipherError("TOKEN_ENCRYPTION_KEY is not configured.")
        try:
            self._fernet = Fernet(encryption_key.encode("utf-8"))
        except (ValueError, TypeError) as exc:
            raise TokenCipherError("TOKEN_ENCRYPTION_KEY must be a valid Fernet key.") from exc

    def encrypt(self, plaintext: str) -> str:
        """Encrypt a plaintext secret into a UTF-8 Fernet token."""
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        """Decrypt a UTF-8 Fernet token back into plaintext."""
        try:
            return self._fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise TokenCipherError(
                "Unable to decrypt stored token; key mismatch or corrupt data."
            ) from exc

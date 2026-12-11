use rand::{rngs::OsRng, RngCore};
use sha2::{Digest, Sha256};

pub fn issue_token() -> (String, Vec<u8>) {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    let token = hex::encode(bytes);
    let hash = Sha256::digest(bytes).to_vec();
    (token, hash)
}

pub fn token_hash(token: &str) -> Option<Vec<u8>> {
    if token.len() != 64 || !token.bytes().all(|b| b.is_ascii_hexdigit()) { return None; }
    let bytes = hex::decode(token).ok()?;
    Some(Sha256::digest(bytes).to_vec())
}

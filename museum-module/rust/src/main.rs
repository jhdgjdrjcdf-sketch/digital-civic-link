use serde::Deserialize;
use std::{env, fs, path::Path};

#[derive(Deserialize)]
struct Asset { id: String, path: String }

fn safe_key(value: &str) -> bool {
    !value.is_empty() && value.len() <= 80 &&
        value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let manifest = env::args().nth(1).unwrap_or_else(|| "assets-manifest.json".into());
    let raw = fs::read_to_string(&manifest)?;
    let assets: Vec<Asset> = serde_json::from_str(&raw)?;
    let mut failed = false;
    for asset in assets {
        let path = Path::new(&asset.path);
        let valid_path = path.components().all(|c| matches!(c, std::path::Component::Normal(_)));
        let exists = path.is_file();
        let valid = safe_key(&asset.id) && valid_path && exists;
        println!("{}: {}", asset.id, if valid { "OK" } else { "INVALID" });
        failed |= !valid;
    }
    if failed { std::process::exit(1); }
    Ok(())
}

use std::collections::HashMap;
use keyring::Entry;

const SERVICE_NAME: &str = "app.staggi";

fn get_entry(key: &str) -> Result<Entry, String> {
    Entry::new(SERVICE_NAME, key).map_err(|e| format!("Keyring init failed: {}", e))
}

#[tauri::command]
pub fn store_secret(key: String, value: String) -> Result<(), String> {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return Err("Secret key cannot be empty".to_string());
    }
    let entry = get_entry(clean_key)?;
    if value.is_empty() {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("Failed to delete secret: {}", e)),
        }
    } else {
        entry
            .set_password(&value)
            .map_err(|e| format!("Failed to store secret: {}", e))
    }
}

#[tauri::command]
pub fn get_secret(key: String) -> Result<Option<String>, String> {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return Ok(None);
    }
    let entry = get_entry(clean_key)?;
    match entry.get_password() {
        Ok(val) => Ok(Some(val)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read secret: {}", e)),
    }
}

#[tauri::command]
pub fn delete_secret(key: String) -> Result<(), String> {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return Ok(());
    }
    let entry = get_entry(clean_key)?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed to delete secret: {}", e)),
    }
}

#[tauri::command]
pub fn store_secrets_batch(entries: HashMap<String, String>) -> Result<(), String> {
    for (k, v) in entries {
        store_secret(k, v)?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_secrets_batch(keys: Vec<String>) -> Result<HashMap<String, String>, String> {
    let mut out = HashMap::new();
    for k in keys {
        if let Ok(Some(val)) = get_secret(k.clone()) {
            if !val.is_empty() {
                out.insert(k, val);
            }
        }
    }
    Ok(out)
}

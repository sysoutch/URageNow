use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn is_repo_root(path: &Path) -> bool {
    path.join("package.json").is_file()
        && path.join("runtime").join("dashboardRuntime.ts").is_file()
}

fn find_repo_root(start: &Path) -> Option<PathBuf> {
    start
        .ancestors()
        .find(|path| is_repo_root(path))
        .map(Path::to_path_buf)
}

pub(crate) fn resolve_repo_root() -> Result<PathBuf, String> {
    if let Ok(repo_root) = std::env::var("URAGE_STUDIO_REPO_ROOT") {
        let explicit_root = PathBuf::from(repo_root.trim());
        if is_repo_root(&explicit_root) {
            return Ok(explicit_root);
        }
    }

    std::env::current_dir()
        .ok()
        .and_then(|path| find_repo_root(&path))
        .or_else(|| {
            std::env::current_exe()
                .ok()
                .and_then(|path| path.parent().and_then(find_repo_root))
        })
        .ok_or_else(|| "Could not locate the URage NOW development checkout.".to_string())
}

const SIDECAR_BASE_NAME: &str = "urage-dashboard-runtime";
const BROKER_BASE_NAME: &str = "urage-native-application-broker";

/// Every place a bundled binary may live: next to the app executable first,
/// then in the resource directory. Tauri places external binaries beside the
/// executable on Windows and Linux, and in the resource folder on some setups.
fn packaged_binary_candidates(app: &AppHandle, base_name: &str) -> Vec<PathBuf> {
    let executable_name = format!("{base_name}{}", std::env::consts::EXE_SUFFIX);

    let executable_directory = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf));
    let resource_directory = app.path().resource_dir().ok();

    let mut candidates: Vec<PathBuf> = executable_directory
        .into_iter()
        .chain(resource_directory)
        .map(|directory| without_verbatim_prefix(directory.join(&executable_name)))
        .collect();
    candidates.dedup();
    candidates
}

/// Tauri's resource_dir() returns a Windows verbatim path (\\?\C:\...), while
/// current_exe() does not. Strip the prefix from plain drive paths so the same
/// folder is not listed twice and error messages stay readable.
pub(crate) fn without_verbatim_prefix(path: PathBuf) -> PathBuf {
    const VERBATIM_PREFIX: &str = r"\\?\";

    match path.to_str() {
        Some(text)
            if text.starts_with(VERBATIM_PREFIX)
                && text[VERBATIM_PREFIX.len()..].chars().nth(1) == Some(':') =>
        {
            PathBuf::from(&text[VERBATIM_PREFIX.len()..])
        }
        _ => path,
    }
}

pub(crate) fn packaged_sidecar_candidates(app: &AppHandle) -> Vec<PathBuf> {
    packaged_binary_candidates(app, SIDECAR_BASE_NAME)
}

pub(crate) fn find_packaged_sidecar(app: &AppHandle) -> Option<PathBuf> {
    packaged_sidecar_candidates(app)
        .into_iter()
        .find(|candidate| candidate.is_file())
}

pub(crate) fn find_packaged_native_application_broker(app: &AppHandle) -> Option<PathBuf> {
    packaged_binary_candidates(app, BROKER_BASE_NAME)
        .into_iter()
        .find(|candidate| candidate.is_file())
}

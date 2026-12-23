fn main() {
    #[cfg(target_os = "macos")]
    {
        for path in [
            "/Library/Developer/CommandLineTools/usr/lib/swift/macosx",
            "/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/lib/swift/macosx",
            "/usr/lib/swift",
        ] {
            if std::path::Path::new(path).exists() {
                println!("cargo:rustc-link-search=native={path}");
            }
        }
        println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");

        // Link Apple Clang's runtime (provides ___isPlatformVersionAtLeast required by ort-sys CoreML)
        if let Ok(output) = std::process::Command::new("xcrun")
            .args(["clang", "--print-resource-dir"])
            .output()
        {
            if output.status.success() {
                let resource_dir = String::from_utf8_lossy(&output.stdout).trim().to_string();
                let darwin_dir = std::path::Path::new(&resource_dir).join("lib").join("darwin");
                if darwin_dir.join("libclang_rt.osx.a").exists() {
                    println!("cargo:rustc-link-search=native={}", darwin_dir.display());
                    println!("cargo:rustc-link-lib=static=clang_rt.osx");
                }
            }
        }
    }
    tauri_build::build()
}

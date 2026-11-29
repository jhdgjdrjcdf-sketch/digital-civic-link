
fn main() {
    cc::Build::new()
        .cpp(true)
        .std("c++20")
        .include("../cpp/include")
        .file("../cpp/src/assessment.cpp")
        .compile("dcl_assessment");

    println!("cargo:rerun-if-changed=../cpp/src/assessment.cpp");
    println!("cargo:rerun-if-changed=../cpp/include/academy/assessment.hpp");
}

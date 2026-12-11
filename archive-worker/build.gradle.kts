plugins {
    kotlin("jvm") version "2.0.21"
    application
}
repositories { mavenCentral() }
dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")
}
kotlin {
    jvmToolchain(17)
    sourceSets.named("main") {
        kotlin.srcDir("../museum-module/workers/kotlin/src/main")
    }
}
application { mainClass.set("dcl.museum.ArchiveWorkerKt") }

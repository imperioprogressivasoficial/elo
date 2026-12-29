import java.util.Properties

plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

val chave = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

// ELO Educação, o app que fica no celular da criança. Sem Firebase e sem biblioteca de fora: conta o tempo, bloqueia e dá a aula sozinho.
android {
    namespace = "edu"
    compileSdk = 36
    defaultConfig {
        applicationId = "br.com.imperioprogressivas.elo.educacao"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        manifestPlaceholders["limpo"] = providers.gradleProperty("site").getOrElse("https").startsWith("http://").toString()
        buildConfigField("String", "SITE", "\"${providers.gradleProperty("site").getOrElse("https://elo.imperioacademyoficial.com")}\"")
    }
    signingConfigs { if (chave.isNotEmpty()) create("loja") { storeFile = rootProject.file(chave.getProperty("storeFile")); storePassword = chave.getProperty("storePassword"); keyAlias = chave.getProperty("keyAlias"); keyPassword = chave.getProperty("keyPassword") } }
    buildTypes {
        release { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro"); signingConfigs.findByName("loja")?.let { signingConfig = it } }
    }
    // As telas e as aulas são as mesmas do site (/edu), sem cópia: vão dentro do app e abrem sem internet.
    sourceSets { getByName("main") { kotlin.srcDir("src/main/kotlin"); assets.srcDir("../../../artifacts/elo-crianca/public/edu") }; getByName("test") { kotlin.srcDir("src/test/kotlin") } }
    androidResources { ignoreAssetsPattern = "!*.apk:!parear.html" }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    lint { checkReleaseBuilds = false }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}

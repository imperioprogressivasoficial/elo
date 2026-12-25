import java.util.Properties

plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
// Um arquivo só do Firebase, com os três pacotes dentro. Sem ele o app compila e abre, só não recebe o cartão da viagem.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

val chave = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }
val site = "elo.imperioacademyoficial.com"
val publicos = "../../../artifacts/elo-crianca/public"

android {
    namespace = "br.elo"
    compileSdk = 36
    defaultConfig {
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "SITE", "\"https://$site\"")
        manifestPlaceholders["site"] = site
        resValue("string", "asset_statements", """[{\"relation\":[\"delegate_permission/common.handle_all_urls\"],\"target\":{\"namespace\":\"web\",\"site\":\"https://$site\"}}]""")
    }
    flavorDimensions += "app"
    productFlavors {
        create("pais") { applicationId = "br.com.imperioprogressivas.elo"; buildConfigField("String", "APP", "\"pais\""); manifestPlaceholders += mapOf("inicio" to "/", "links" to "/trajeto") }
        create("motorista") { applicationId = "br.com.imperioprogressivas.elo.motorista"; buildConfigField("String", "APP", "\"motorista\""); manifestPlaceholders += mapOf("inicio" to "/motorista", "links" to "/motorista") }
        create("escola") { applicationId = "br.com.imperioprogressivas.elo.escola"; buildConfigField("String", "APP", "\"escola\""); manifestPlaceholders += mapOf("inicio" to "/painel", "links" to "/painel") }
    }
    signingConfigs { if (chave.isNotEmpty()) create("loja") { storeFile = rootProject.file(chave.getProperty("storeFile")); storePassword = chave.getProperty("storePassword"); keyAlias = chave.getProperty("keyAlias"); keyPassword = chave.getProperty("keyPassword") } }
    buildTypes { release { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro"); signingConfigs.findByName("loja")?.let { signingConfig = it } } }
    // Os desenhos dos veículos são os mesmos do site, sem cópia.
    sourceSets {
        getByName("main") { kotlin.srcDir("src/main/kotlin"); assets.srcDir("$publicos/avisos") }
        getByName("pais") { kotlin.srcDir("src/semgps/kotlin") }
        getByName("escola") { kotlin.srcDir("src/semgps/kotlin") }
        getByName("motorista") { kotlin.srcDir("src/motorista/kotlin") }
        getByName("test") { kotlin.srcDir("src/test/kotlin") }
    }
    buildFeatures { buildConfig = true; resValues = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    testOptions { unitTests { isIncludeAndroidResources = true; all { it.systemProperty("robolectric.graphicsMode", "NATIVE"); it.systemProperty("cartoes", System.getenv("CARTOES") ?: ""); it.maxHeapSize = "2g" } } }
    lint { checkReleaseBuilds = false }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.core:core:1.17.0")
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.6.2")
    implementation("com.google.firebase:firebase-messaging:25.0.1")
    "motoristaImplementation"("com.google.androidbrowserhelper:locationdelegation:1.1.2")
    "motoristaImplementation"("com.google.android.gms:play-services-location:21.3.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16")
    testImplementation("androidx.test:core:1.7.0")
}

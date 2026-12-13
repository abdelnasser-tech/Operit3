# Operit Java Project

A Java project template using a standard Gradle build.

## Project structure

```
operit-java-project/
├── build.gradle.kts          # Gradle build configuration
├── settings.gradle.kts       # Gradle project configuration
├── src/
│   ├── main/
│   │   ├── java/com/operit/app/
│   │   │   ├── Main.java           # Main entry point
│   │   │   └── Calculator.java     # Example class
│   │   └── resources/
│   │       └── application.properties
│   └── test/java/com/operit/app/
│       └── CalculatorTest.java     # Unit tests
└── .gitignore
```

## Quick start

1. Install OpenJDK 17 and Gradle from Terminal, Environment setup.
2. Initialize the Gradle wrapper with the workspace button. The first run downloads Gradle 8.5.
3. Build, run, test, package a JAR, or clean with the workspace buttons.

Manual commands:

```bash
./gradlew build
./gradlew run
./gradlew test
./gradlew jar
java -jar build/libs/operit-java-project-1.0.0.jar
```

## Features

- Standard Gradle project structure
- Java 17
- JUnit 5 unit tests
- Maven Central package management
- Fat JAR with all dependencies

## Add dependencies

Edit `build.gradle.kts`:

```kotlin
dependencies {
    implementation("com.google.guava:guava:32.1.2-jre")
    implementation("com.google.code.gson:gson:2.10.1")
}
```

Happy coding!

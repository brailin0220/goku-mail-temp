# Goku Mail Temp

A free, open-source Android app for **temporary email addresses** and **public SMS reception numbers**. Generate a disposable address in seconds, receive messages and verification codes, and protect your real inbox from spam.

Built and maintained by **Brailin Alvarez** (Dominican Republic) as an independent open-source project. The interface is in Spanish.

## Features

- **Temporary email, 32 domain/provider choices** across five public temp-mail services:
  - mail.tm
  - temp-mail.io
  - TempMail.lol
  - Guerrilla Mail
  - TempMail.plus
- Domains ordered shortest-first, so you can pick the quickest address to type.
- Inbox inside the app: read messages, view verification codes, copy / refresh / change the address.
- **"Números" tab:** free public phone numbers for receiving SMS in the app, with a selector of 31 countries (numbers provided by quackr.io and loaded live).
- Pure-black dark mode.
- No account, no ads, no tracking. Mailbox state is stored only on the device.

## How it works

The whole UI is a single HTML/CSS/JS page (`assets/index.html`) running in a WebView. Because the temp-mail APIs do not send CORS headers, all network calls go through a small native Java bridge (`src/com/brailin/gokumailtemp/MainActivity.java`) that also keeps per-host cookies (Guerrilla Mail sessions depend on them).

| Piece | File |
|---|---|
| UI + app logic | `assets/index.html` |
| Native HTTP bridge | `src/com/brailin/gokumailtemp/MainActivity.java` |
| Manifest | `AndroidManifest.xml` |
| Logic tests | `tests/logic-test.js` |

Package: `com.brailin.gokumailtemp` · Current version: 1.5 (versionCode 6)

## Build

The app is built with the plain Android command-line tools — no Gradle, no Android Studio required:

```bash
./build.sh
```

`build.sh` expects a JDK and the Android SDK build-tools/platform (android-34) and can be pointed at them with `JAVA_HOME` / `ANDROID_SDK`. It compiles resources with `aapt2`, compiles the Java sources, dexes with `d8`, and assembles the APK. Signing is intentionally not part of the open-source build: sign with your own keystore before distributing.

## Contributing

Issues and pull requests are welcome. This project is maintained by one person in his spare time; small, focused contributions are the easiest to review and merge.

## License

MIT — see [LICENSE](LICENSE).

---

## En español

**Goku Mail Temp** es una app Android gratuita y de código abierto para crear **correos temporales** y consultar **números públicos para recibir SMS**. Genera una dirección desechable en segundos, recibe mensajes y códigos de verificación, y protege tu correo real del spam.

- 5 servicios de correo temporal y 32 opciones de dominio (del más corto al más largo).
- Pestaña «Números» con números públicos de más de 30 países para recibir SMS dentro de la app.
- Sin cuentas, sin anuncios y sin rastreo; todo se guarda solo en el teléfono.
- Interfaz completamente en español, con modo oscuro negro puro.

Hecha y mantenida por Brailin Alvarez. Licencia MIT.

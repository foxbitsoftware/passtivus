# Security policy

Passtivus makes passwords, so security bugs matter more here than most places.

## Reporting a vulnerability

Please report it privately: on GitHub, open this repository's **Security** tab and choose **Report a vulnerability**. Don't open a public issue or pull request for it.

Include what you found, how to reproduce it, and what an attacker could do with it. You'll get an acknowledgment, and a fix or a decision, as quickly as a small project allows.

## What counts

- **Randomness:** any bias in how words, lines, digits or symbols are picked, or any use of a non-cryptographic random source.
- **Strength math:** a strength figure that overstates what an attacker faces, even one who knows Passtivus, the settings and every list it picks from.
- **Leaks:** a generated passphrase, or a password given to `passtivus airing` or `understudy`, written anywhere it shouldn't be, such as logs, telemetry, shell history or crash reports. `--copy` clears the clipboard after 30 seconds; a clipboard manager that keeps a history is outside its reach.
- **Network:** any network request other than these two, or one of them that nobody typed. `--out-there` sends the first 5 characters of a password's SHA-1 hash, and nothing more. `passtivus library-card` downloads two transcript files, and sends nothing about you.
- **The lines:** any way to make Passtivus use other lines than the ones it was released with. It checks both files after `library-card` downloads them, and the lines every time it reads them.
- **Supply chain:** a dependency or build step that could change what gets generated.

## Supported versions

Only the latest release gets fixes.

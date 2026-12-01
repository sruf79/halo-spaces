# Inter

Typeface used for the interface of halo.spaces on Windows and Linux (on macOS the
system font is used). The files are unchanged copies from the official release.

- Font: [Inter](https://github.com/rsms/inter) 4.1 by Rasmus Andersson and the Inter Project Authors
- License: SIL Open Font License 1.1, see `LICENSE.txt` in this folder
- Source: https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip
  (SHA-256 9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e),
  files `web/InterVariable.woff2` and `web/InterVariable-Italic.woff2`

SHA-256 of the bundled files:

- `InterVariable.woff2` 693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3
- `InterVariable-Italic.woff2` e564f652916db6c139570fefb9524a77c4d48f30c92928de9db19b6b5c7a262a
- `LICENSE.txt` 262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a

The fonts are loaded only from inside the add-on package; nothing is downloaded at run time.

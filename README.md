<div align="center">
  <img src="logo.png" alt="PDF Connect Logo" width="120" height="120" />
  <h1>📄 PDF Connect</h1>
  <p><b>A modern, lightweight, and cross-platform PDF manager.</b></p>
  <p><i>Merge, Reorder, Rotate, and Secure your PDF documents with ease.</i></p>

  [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
  ![Version](https://img.shields.io/badge/version-1.0.0-green.svg)
  ![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-lightgrey.svg)
</div>

<hr />

## 🚀 What PDF Connect Can Do

PDF Connect is designed to simplify your PDF workflows. Whether you need to combine multiple reports, fix a wrongly scanned page orientation, or protect sensitive data, this app has you covered:

- **🔗 Merge PDFs**: Combine multiple files into one seamless document.
- **🔄 Reorder Pages**: Intuitive drag-and-drop interface to swap pages.
- **🔃 Rotate Pages**: Fix orientation issues with a single click.
- **🔒 Password Protection**: Secure your output files with industry-standard encryption (AES-256).
- **📦 Standalone**: Packaged as a single executable for Linux and Windows — no Node.js required on the target machine.

## 🛠️ How It Works

PDF Connect uses a modern tech stack to ensure performance and reliability:

- **Backend**: Powered by **Node.js** and **Express**.
- **PDF Core**: Uses [pdf-lib](https://pdf-lib.js.org/) for high-performance, client-agnostic PDF manipulation.
- **Security**: Integrates with [QPDF](https://github.com/qpdf/qpdf) for robust file encryption and optimization.
- **Build System**: Utilizes [Bun](https://bun.sh/) to compile the entire application — including static assets (HTML/CSS/JS) — into a single, zero-dependency binary.
- **Frontend**: A clean, responsive UI built with Vanilla JavaScript, CSS Grid, and Flexbox for maximum compatibility and speed.

## 📖 How to Use

### 1. Ready-to-Run (Standalone Binary)

This is the easiest way for end users. No Node.js required!

1. Download the latest release from the [**Releases**](https://github.com/SmejkyJ/pdf-connect/releases) page.
2. Run the executable for your system:
   - **Linux**: `./pdf-connect`
   - **Windows**: `pdf-connect.exe`

Once running, the application will automatically open in your default web browser.

### 2. Developer Mode (Running from Source)

If you have Node.js installed and want to run it from the source code:

```bash
# Install dependencies
npm install

# Start the server
npm start
```
The app will open at `http://localhost:3000`.

### 3. Using the App

1. **Upload**: Click the "Upload" zone or drag your PDF files into the window.
2. **Arrange**: Click and drag pages to reorder them as you like.
3. **Edit**: Use the rotation icons on each page to fix the orientation.
4. **Secure**: (Optional) Enter a password in the security field.
5. **Export**: Click "Export" to generate and download your new PDF!

## 🔨 Building from Source

To build your own standalone binaries, we use **Bun** for lightning-fast compilation:

```bash
# Build for all platforms (Linux & Windows)
npm run build

# Build only for Linux
node build.js --linux

# Build only for Windows
node build.js --windows
```

*Note: Building requires [Bun](https://bun.sh/) to be installed on your system.*

## 📋 Requirements

*   **Runtime**: [QPDF](https://github.com/qpdf/qpdf) must be installed on your system if you want to use the **password protection** feature.
*   **Build**: [Bun](https://bun.sh/) (only needed for creating the standalone `.exe` or Linux binary).

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

<hr />

<div align="center">
  Made with ❤️ for better PDF management.
</div>

# Playwright Web Archiver

A robust Node.js script built with Playwright to extract high-fidelity visual records of webpages. It bypasses lazy-loading by systematic scrolling and captures hidden content inside interactive elements (tabs, accordions, etc.) as both full-page images and PDFs.

## Features

- **Lazy Loading Bypass**: Gradually scrolls through the page to trigger all dynamic assets.
- **Interactive State Capture**: Automatically identifies and clicks tabs, accordions, and buttons to reveal hidden content.
- **High-Fidelity Output**: Generates both full-page PNG screenshots and PDFs (emulated in screen mode).
- **Navigation Safety**: Detects if a click triggers a page change and automatically returns to the target URL.
- **Modal Handling**: Attempts to close overlays or modals using common close selectors or the Escape key.
- **Dynamic Naming**: Saves outputs with unique names based on the interacted element's content.

## Prerequisites

- [Node.js](https://nodejs.org/) (v14 or higher)
- [npm](https://www.npmjs.com/)

## Installation

1. Clone or download this repository.
2. Navigate to the project directory.
3. Install the dependencies:
   ```bash
   npm install
   ```
4. Install the necessary Playwright browsers (if not already installed):
   ```bash
   npx playwright install chromium
   ```

## Usage

Run the script by providing a target URL as a command-line argument:

```bash
node index.js <target-url>
```

**Example:**
```bash
node index.js https://www.example.com
```

## Output

All generated files are saved in the `/output` directory:
- `00_initial_state.png` / `.pdf`: The page after full scroll and lazy-loading.
- `[Index]_[ElementName].png` / `.pdf`: The state of the page after interacting with a specific UI element.

## Configuration

The script is configured with the following defaults in `index.js`:
- **Viewport**: 1280x800
- **Scroll Step**: 500px
- **Interaction Wait**: 2 seconds after each click to allow content rendering.
- **Fallback Wait**: 3 seconds after initial load.

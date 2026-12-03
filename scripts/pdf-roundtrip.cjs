// Run against a local dev server. The browser context starts with empty storage.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright");
const { default: PDFDocument } = require("@react-pdf/pdfkit");
const pdfjs = require("pdfjs-dist");

const target = "https://example.org/slides";
async function fixture() {
  const doc = new PDFDocument();
  const chunks = [];
  const bytes = new Promise((resolve) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.font("Helvetica-Bold").text("Example Person", 60, 60);
  doc.font("Helvetica").text("example@example.org", 60, 85);
  doc.font("Helvetica-Bold").text("SELECTED TALKS", 60, 130);
  doc.text("Example Event", 60, 160).text("2024 ~ 2025", 400, 160);
  doc.font("Helvetica").text("https://example.org", 60, 185);
  doc.text("Example summary.", 60, 210);
  doc.text("•", 68, 235).text("Sample slides", 85, 235);
  doc.link(85, 235, doc.widthOfString("Sample slides"), 14, target);
  doc.font("Helvetica-Bold").text("SKILLS", 60, 285);
  doc.font("Helvetica").text("• Example skill", 68, 310);
  doc.end();
  return bytes;
}

async function run() {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => console.error(error.message));
    await page.route("https://**/*", route => route.abort());
    await page.goto(
      new URL("/resume-import", process.env.APP_URL || "http://127.0.0.1:3000")
        .href
    );
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "example.pdf",
        mimeType: "application/pdf",
        buffer: await fixture(),
      });
    await page.getByRole("button", { name: "Import and Continue" }).click();
    await page.waitForURL("**/resume-builder");
    await page
      .frameLocator("main iframe[srcdoc]")
      .getByText("Sample slides", { exact: true })
      .waitFor();
    const exportButton = page
      .locator('a[download][href^="blob:"]')
      .filter({ hasText: /^PDF$/ });
    const pending = page.waitForEvent("download");
    await exportButton.click();
    const file = await pending;
    const pdf = await pdfjs.getDocument({
      data: new Uint8Array(await fs.readFile(await file.path())),
    }).promise;
    try {
      const output = await pdf.getPage(1);
      const { items } = await output.getTextContent();
      const pos = (text) => {
        const item = items.find((item) => item.str === text);
        assert.ok(item, "Missing exported text: " + text);
        return item.transform;
      };
      assert.ok(pos("SELECTED TALKS")[5] > pos("SKILLS")[5]);
      const title = pos("Example Event"),
        date = pos("2024 ~ 2025");
      assert.ok(date[4] > title[4] && Math.abs(date[5] - title[5]) < 6);
      assert.ok(
        (await output.getAnnotations()).some((link) => link.url === target)
      );
    } finally {
      await pdf.destroy();
    }
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

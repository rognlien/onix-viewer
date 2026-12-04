const path = require("path");
const {
  test, describe, assert, render, renderSource, rowsNamed, stubClipboard, FIXTURES, SAMPLES,
} = require("../harness");

describe("Copying the displayed dialect", () => {
  const fs2 = require("fs");
  function flip(window) {
    window.document.querySelector('[data-action="dialect-toggle"]').click();
  }
  function copyAll(window) {
    const copied = stubClipboard(window);
    window.document.querySelector('[data-action="copy-xml"]').click();
    return copied;
  }
  // Every start tag in order, so a swapped or misplaced name fails too.
  function elementNames(xml) {
    return [...xml.matchAll(/<([A-Za-z][A-Za-z0-9]*)[\s>/]/g)].map((m) => m[1]);
  }
  function firstDifference(produced, expected) {
    const index = produced.findIndex((name, i) => name !== expected[i]);
    const at = index === -1 && produced.length !== expected.length ? Math.min(produced.length, expected.length) : index;
    return at === -1 ? null : `start tag ${at}: got <${produced[at]}>, want <${expected[at]}>`;
  }

  test("untranslated, Copy XML still hands over the source byte for byte", () => {
    const w = render("onix-3.0-short-codelists.xml");
    const source = fs2.readFileSync(path.join(FIXTURES, "onix-3.0-short-codelists.xml"), "utf8");
    assert(copyAll(w).text === source, "an untouched view must copy the file unchanged");
  });

  test("translated, Copy XML hands over the converted document", () => {
    const w = render("onix-3.0-short-codelists.xml");
    flip(w);
    const xml = copyAll(w).text;
    assert(xml.includes("<ProductIdentifier>"), `expected reference names, got: ${xml.slice(0, 200)}`);
    assert(xml.includes("<LanguageRole>01</LanguageRole>"), "data elements should translate too");
    assert(!/<b221>|<b253>|<productidentifier>/.test(xml), "no short tags should remain");
    assert(xml.includes('xmlns="http://ns.editeur.org/onix/3.0/reference"'),
      "the namespace must follow the dialect, or the copy isn't valid ONIX");
    assert(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'),
      "the XML declaration should be carried across");
    assert(xml.includes("<!-- Short dialect"), "comments should survive");
  });

  test("translated, Copy node XML hands over the converted subtree", () => {
    const w = render("onix-3.0-short-codelists.xml");
    flip(w);
    const row = rowsNamed(w, "ProductIdentifier")[0];
    const copied = stubClipboard(w);
    row.querySelector(".px-node-menu-btn").click();
    w.document.querySelector('[data-node-action="copy-xml"]').click();
    assert(copied.text.startsWith("<ProductIdentifier>"), `got: ${copied.text}`);
    assert(copied.text.includes("<ProductIDType>15</ProductIDType>"), `got: ${copied.text}`);
    // A subtree that inherited the namespace still shouldn't gain one.
    assert(!copied.text.includes("xmlns="), `subtree should not declare a namespace: ${copied.text}`);
  });

  test("converting the real sample reproduces the reference-dialect file", () => {
    // Onix/ holds one record supplied in both dialects — an exact oracle.
    const shortFile = fs2.readFileSync(path.join(SAMPLES, "onix-3.1-shorttags.xml"), "utf8");
    const referenceFile = fs2.readFileSync(path.join(SAMPLES, "onix-3.1-refnames.xml"), "utf8");
    const w = renderSource(shortFile);
    flip(w);
    const converted = copyAll(w).text;
    const difference = firstDifference(elementNames(converted), elementNames(referenceFile));
    assert(!difference, `the conversion differs from the other file at ${difference}`);
    assert(converted.includes('xmlns="http://ns.editeur.org/onix/3.1/reference"'),
      "converted document should carry the reference namespace");
    // XHTML inside textformat="05" content is not ONIX and must be left alone.
    assert(converted.includes("<p><strong>Maj Sjöwall</strong>"), "inline XHTML should be untouched");
  });

  test("the reverse conversion reproduces the short-tag file", () => {
    const shortFile = fs2.readFileSync(path.join(SAMPLES, "onix-3.1-shorttags.xml"), "utf8");
    const referenceFile = fs2.readFileSync(path.join(SAMPLES, "onix-3.1-refnames.xml"), "utf8");
    const w = renderSource(referenceFile);
    flip(w);
    const converted = copyAll(w).text;
    const difference = firstDifference(elementNames(converted), elementNames(shortFile));
    assert(!difference, `the conversion differs from the other file at ${difference}`);
    assert(converted.includes('xmlns="http://ns.editeur.org/onix/3.1/short"'),
      "converted document should carry the short namespace");
    assert(converted.includes("<ONIXmessage "), "the root should use the short spelling");
  });

  // Download builds a Blob, hands it to an anchor with a download attribute
  // and clicks it. jsdom has no object URLs and navigates nowhere, so this
  // stands in for all three and records what the browser would have saved.
  function downloadAll(window) {
    const saved = { text: null, type: null, name: null, href: null };
    window.Blob = function (parts, options) {
      saved.text = parts.join("");
      saved.type = options.type;
    };
    window.URL.createObjectURL = () => "blob:https://example.com/oxv-test";
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () {
      saved.name = this.download;
      saved.href = this.getAttribute("href");
    };
    window.document.querySelector('[data-action="download-xml"]').click();
    return saved;
  }

  test("untranslated, Download saves the source under the file's own name", () => {
    const w = render("onix-3.0-short-codelists.xml");
    const source = fs2.readFileSync(path.join(FIXTURES, "onix-3.0-short-codelists.xml"), "utf8");
    const saved = downloadAll(w);
    assert(saved.text === source, "an untouched view must download the file unchanged");
    assert(saved.type === "application/xml", `got type ${saved.type}`);
    assert(saved.name === "onix-3.0-short-codelists.xml", `got name ${saved.name}`);
    assert(saved.href === "blob:https://example.com/oxv-test", "the link should point at the blob");
    assert(!w.document.querySelector("a[download]"), "the temporary link should be removed");
  });

  test("translated, Download saves the converted document, named for its dialect", () => {
    const w = render("onix-3.0-short-codelists.xml");
    flip(w);
    const copied = copyAll(w).text;
    const saved = downloadAll(w);
    assert(saved.text === copied, "the download should be what Copy XML hands over");
    assert(saved.name === "onix-3.0-short-codelists-reference-names.xml", `got name ${saved.name}`);
  });

  test("a reference file translated to short tags is named for short tags", () => {
    const w = render("onix-3.0-reference.xml");
    flip(w);
    assert(downloadAll(w).name === "onix-3.0-reference-short-tags.xml", "suffix should follow the dialect");
  });

  test("Download declares UTF-8, the encoding it writes, in place of the file's own", () => {
    const source = fs2.readFileSync(path.join(FIXTURES, "onix-3.1-valid.xml"), "utf8");
    const latin1 = source.replace('encoding="UTF-8"', "encoding='ISO-8859-1'");
    const saved = downloadAll(renderSource(latin1, "latin-1.xml"));
    assert(saved.text === source.replace('encoding="UTF-8"', "encoding='UTF-8'"),
      `only the declared encoding changes; got ${saved.text.slice(0, 60)}`);
    const utf8 = source.replace('encoding="UTF-8"', 'encoding="utf-8"');
    assert(downloadAll(renderSource(utf8, "utf-8.xml")).text === utf8, "a UTF-8 declaration is kept as written");
  });

  test("Download is an icon named by its tooltip", () => {
    const w = render("onix-3.0-reference.xml");
    const button = w.document.querySelector('[data-action="download-xml"]');
    assert(button.querySelector("svg.px-icon"), "the button should carry an icon");
    assert(button.title === "Download the XML as shown", `title: ${button.title}`);
    assert(button.getAttribute("aria-label") === "Download XML", "and a name for screen readers");
  });

  test("returning to the source dialect hands back the untouched source", () => {
    const w = render("onix-3.0-short-codelists.xml");
    const source = fs2.readFileSync(path.join(FIXTURES, "onix-3.0-short-codelists.xml"), "utf8");
    flip(w);
    flip(w);
    assert(copyAll(w).text === source, "back at the source dialect, the copy is the file itself");
  });
});

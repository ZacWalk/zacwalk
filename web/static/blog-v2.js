const entries = [...document.querySelectorAll(".blog-entry details")];

function openEntry(hash) {
  const article = document.getElementById(hash.slice(1));
  if (!article?.classList.contains("blog-entry")) return;
  article.querySelector("details").open = true;
  return article;
}

function followFragment() {
  openEntry(location.hash)?.scrollIntoView({ block: "start" });
}

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener("click", () => openEntry(link.hash));
});
window.addEventListener("hashchange", followFragment);
followFragment();

document.querySelectorAll("[data-blog-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    for (const entry of entries) {
      entry.open = button.dataset.blogToggle === "open";
    }
  });
});
document.querySelector("[data-blog-actions]").hidden = false;

document.querySelectorAll("[data-code-block]").forEach((block) => {
  const code = block.querySelector("code");
  const copy = block.querySelector("[data-code-copy]");
  const wrap = block.querySelector("[data-code-wrap]");
  const status = block.querySelector("[data-code-status]");
  copy.hidden = false;
  wrap.hidden = false;

  wrap.addEventListener("click", () => {
    const wrapped = wrap.getAttribute("aria-pressed") !== "true";
    wrap.setAttribute("aria-pressed", String(wrapped));
    block.classList.toggle("code-wrap", wrapped);
  });

  copy.addEventListener("click", async () => {
    if (!navigator.clipboard?.writeText) {
      status.textContent = "Clipboard unavailable. Select the code and copy it manually.";
      return;
    }
    copy.disabled = true;
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = "Code copied.";
    } catch (error) {
      console.error("Could not copy the article code.", error);
      status.textContent = "Copy failed. Select the code and copy it manually.";
    } finally {
      copy.disabled = false;
    }
  });
});

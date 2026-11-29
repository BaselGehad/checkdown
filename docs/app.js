// TP Walkdown placeholder. All data stays in the browser; no ISO data is stored in this repo.
const isoInput = document.getElementById("iso");
isoInput.addEventListener("change", () => {
  const file = isoInput.files[0];
  if (!file) return;
  const li = document.createElement("li");
  li.textContent = "Loaded: " + file.name + " (checklist generation comes next)";
  document.getElementById("checklist").replaceChildren(li);
});

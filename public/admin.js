const loginPanel = document.querySelector("#login-panel");
const editorPanel = document.querySelector("#editor-panel");
const loginForm = document.querySelector("#login-form");
const invitationForm = document.querySelector("#invitation-form");
const loginStatus = document.querySelector("#login-status");
const editorStatus = document.querySelector("#editor-status");
const eventEditor = document.querySelector("#event-editor");
const saveButton = document.querySelector("#save-button");

function showStatus(element, message, isError = false, commitUrl = "") {
  element.replaceChildren();
  element.dataset.error = String(isError);
  element.append(document.createTextNode(message));

  if (commitUrl) {
    element.append(document.createTextNode(" "));
    const link = document.createElement("a");
    link.href = commitUrl;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "View commit";
    element.append(link);
  }
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    cache: "no-store",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    throw new Error(result.error || `Request failed (HTTP ${response.status}).`);
  }
  return result;
}

function renderEvents(events) {
  eventEditor.replaceChildren();
  for (const [index, event] of events.entries()) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "event-fields";
    const heading = document.createElement("h3");
    heading.textContent = `EVENT ${index + 1}`;
    fieldset.append(heading);

    for (const [name, labelText, value, maxLength, multiline] of [
      ["label", "Small label", event.label, 30, false],
      ["title", "Event title", event.title, 100, false],
      ["description", "Description", event.description, 240, true],
    ]) {
      const label = document.createElement("label");
      const input = document.createElement(multiline ? "textarea" : "input");
      const id = `event-${index}-${name}`;
      label.htmlFor = id;
      label.textContent = labelText;
      input.id = id;
      input.name = name;
      input.value = value;
      input.required = true;
      input.maxLength = maxLength;
      fieldset.append(label, input);
    }
    eventEditor.append(fieldset);
  }
}

function renderEditor(data) {
  for (const key of ["brideName", "groomName", "date", "venueName", "venueAddress", "rsvpEmail", "attire"]) {
    invitationForm.elements.namedItem(key).value = data[key] || "";
  }
  renderEvents(data.events);
  loginPanel.hidden = true;
  editorPanel.hidden = false;
}

async function loadEditor() {
  const result = await requestJson("/.netlify/functions/admin-data");
  renderEditor(result.data);
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = loginForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  showStatus(loginStatus, "Signing in…");

  try {
    const result = await requestJson("/.netlify/functions/admin-auth", {
      method: "POST",
      body: JSON.stringify({
        action: "login",
        username: loginForm.elements.username.value,
        password: loginForm.elements.password.value,
      }),
    });
    loginForm.elements.password.value = "";
    if (!result.authenticated) {
      throw new Error("Sign-in was not confirmed.");
    }
    await loadEditor();
  } catch (error) {
    showStatus(loginStatus, error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

invitationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  saveButton.disabled = true;
  showStatus(editorStatus, "Saving changes to GitHub…");

  const form = invitationForm.elements;
  const events = [...eventEditor.querySelectorAll(".event-fields")];
  const data = {
    brideName: form.brideName.value,
    groomName: form.groomName.value,
    date: form.date.value,
    venueName: form.venueName.value,
    venueAddress: form.venueAddress.value,
    rsvpEmail: form.rsvpEmail.value,
    attire: form.attire.value,
    events: events.map((fieldset) => ({
      label: fieldset.querySelector('[name="label"]').value,
      title: fieldset.querySelector('[name="title"]').value,
      description: fieldset.querySelector('[name="description"]').value,
    })),
  };

  try {
    const result = await requestJson("/.netlify/functions/admin-data", {
      method: "PUT",
      body: JSON.stringify(data),
    });
    showStatus(editorStatus, result.message, false, result.commitUrl);
  } catch (error) {
    showStatus(editorStatus, error.message, true);
  } finally {
    saveButton.disabled = false;
  }
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    await requestJson("/.netlify/functions/admin-auth", {
      method: "POST",
      body: JSON.stringify({ action: "logout" }),
    });
    editorPanel.hidden = true;
    loginPanel.hidden = false;
    showStatus(loginStatus, "You have signed out.");
  } catch (error) {
    showStatus(editorStatus, error.message, true);
  }
});

async function initializeAdmin() {
  try {
    const result = await requestJson("/.netlify/functions/admin-auth");
    if (result.authenticated) {
      await loadEditor();
    }
  } catch (error) {
    showStatus(loginStatus, error.message, true);
  }
}

initializeAdmin();

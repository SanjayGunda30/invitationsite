const invitation = document.querySelector("#invitation");
const openButtons = document.querySelectorAll(".open-invitation");
const shareButton = document.querySelector("#copy-link");
const shareStatus = document.querySelector("#share-status");
const siteStatus = document.querySelector("#site-status");

for (const button of openButtons) {
  button.addEventListener("click", () => {
    invitation.hidden = false;
    for (const trigger of openButtons) {
      trigger.setAttribute("aria-expanded", "true");
    }
    invitation.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function setText(id, value) {
  document.querySelector(`#${id}`).textContent = value;
}

function formatWeddingDate(value) {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error("The invitation date is invalid.");
  }
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date).toUpperCase();
}

function renderEvents(events) {
  const eventList = document.querySelector("#event-list");
  eventList.replaceChildren();

  for (const [index, event] of events.entries()) {
    const row = document.createElement("article");
    row.className = "schedule-row";

    const label = document.createElement("span");
    label.className = "schedule-time";
    label.textContent = event.label;

    const details = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = event.title;
    const description = document.createElement("p");
    description.textContent = event.description;
    details.append(title, description);

    const number = document.createElement("span");
    number.className = "schedule-icon";
    number.setAttribute("aria-hidden", "true");
    number.textContent = String(index + 1).padStart(2, "0");

    row.append(label, details, number);
    eventList.append(row);
  }
}

function renderRsvp(email) {
  const container = document.querySelector("#rsvp-container");
  container.replaceChildren();

  if (!email) {
    const note = document.createElement("p");
    note.className = "rsvp-note";
    note.textContent = "KINDLY RSVP — CONTACT DETAILS TO FOLLOW";
    container.append(note);
    return;
  }

  const link = document.createElement("a");
  link.className = "button button-dark";
  link.href = `mailto:${email}?subject=${encodeURIComponent("Wedding RSVP - Ram and Sita")}`;
  link.append(document.createTextNode("KINDLY RSVP "));
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "↗";
  link.append(arrow);
  container.append(link);
}

function renderInvitation(data) {
  const couple = `${data.brideName} & ${data.groomName}`;
  const date = formatWeddingDate(data.date);

  document.title = `${couple} — Wedding Invitation`;
  document.querySelector('meta[name="description"]').content =
    `Join ${data.brideName} and ${data.groomName} for their wedding on ${date}.`;

  for (const id of ["hero-bride", "invite-bride", "footer-bride"]) {
    setText(id, id === "hero-bride" ? data.brideName.toUpperCase() : data.brideName);
  }
  for (const id of ["hero-groom", "invite-groom", "footer-groom"]) {
    setText(id, id === "hero-groom" ? data.groomName.toUpperCase() : data.groomName);
  }
  setText("header-date", date);
  setText("hero-date", date);
  setText("invite-date", date);
  setText("footer-date", date);
  setText("initial-bride", data.brideName.slice(0, 1).toUpperCase());
  setText("initial-groom", data.groomName.slice(0, 1).toUpperCase());
  setText("attire", data.attire);
  document.querySelector("#hero-photo").setAttribute("aria-label", `Open ${couple}'s wedding invitation`);

  const address = data.venueAddress || "Address and directions will be shared soon.";
  setText("invite-venue", [data.venueName || "Venue details to be announced", data.venueAddress].filter(Boolean).join("\n"));
  setText("venue-name", data.venueName || "LOCATION TO BE ANNOUNCED");
  setText("venue-address", address);

  const mapLink = document.querySelector("#map-link");
  if (data.venueName || data.venueAddress) {
    const mapUrl = new URL("https://maps.google.com/");
    mapUrl.searchParams.set("q", [data.venueName, data.venueAddress].filter(Boolean).join(" "));
    mapLink.href = mapUrl.toString();
    mapLink.hidden = false;
  } else {
    mapLink.hidden = true;
  }

  renderEvents(data.events);
  renderRsvp(data.rsvpEmail);

  const weddingDate = new Date(`${data.date}T00:00:00`).getTime();
  const updateCountdown = () => {
    const remaining = weddingDate - Date.now();
    setText("days", String(Math.max(0, Math.ceil(remaining / 86_400_000))).padStart(2, "0"));
  };
  updateCountdown();
  window.setInterval(updateCountdown, 60_000);
}

async function loadInvitation() {
  try {
    const response = await fetch("/data/invitation.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Invitation details returned HTTP ${response.status}.`);
    }
    renderInvitation(await response.json());
  } catch (error) {
    siteStatus.hidden = false;
    siteStatus.textContent = "The latest invitation details could not be loaded. Please try again later.";
    console.error(error);
  }
}

loadInvitation();

shareButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(window.location.href);
    shareStatus.textContent = "Invitation link copied.";
  } catch (error) {
    shareStatus.textContent = "Copying isn’t available here. Please copy the page address from your browser.";
  }
});

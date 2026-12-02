import {
  hasSameOrigin,
  hasValidSession,
  jsonResponse,
} from "../lib/auth.mjs";

const repository = "SanjayGunda30/invitationsite";
const branch = "main";
const filePath = "data/invitation.json";
const apiUrl = `https://api.github.com/repos/${repository}/contents/${filePath}`;

function validateInvitation(value) {
  const errors = [];
  const stringFields = {
    brideName: [1, 80],
    groomName: [1, 80],
    venueName: [0, 160],
    venueAddress: [0, 300],
    rsvpEmail: [0, 254],
    attire: [1, 160],
  };

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { errors: ["Invitation data must be an object."] };
  }

  for (const [field, [min, max]] of Object.entries(stringFields)) {
    const item = value[field];
    if (typeof item !== "string" || item.trim().length < min || item.length > max) {
      errors.push(`${field} must be ${min ? "non-empty and " : ""}at most ${max} characters.`);
    }
  }

  if (typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) {
    errors.push("date must use YYYY-MM-DD format.");
  } else {
    const parsedDate = new Date(`${value.date}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value.date) {
      errors.push("date must be a real calendar date.");
    }
  }

  if (
    typeof value.rsvpEmail === "string" &&
    value.rsvpEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.rsvpEmail)
  ) {
    errors.push("rsvpEmail must be a valid email address or blank.");
  }

  if (!Array.isArray(value.events) || value.events.length < 1 || value.events.length > 5) {
    errors.push("events must contain between 1 and 5 items.");
  } else {
    for (const [index, event] of value.events.entries()) {
      if (!event || typeof event !== "object" || Array.isArray(event)) {
        errors.push(`Event ${index + 1} must be an object.`);
        continue;
      }
      for (const [field, max] of [["label", 30], ["title", 100], ["description", 240]]) {
        if (typeof event[field] !== "string" || !event[field].trim() || event[field].length > max) {
          errors.push(`Event ${index + 1} ${field} must be non-empty and at most ${max} characters.`);
        }
      }
    }
  }

  if (errors.length) {
    return { errors };
  }

  return {
    data: {
      brideName: value.brideName.trim(),
      groomName: value.groomName.trim(),
      date: value.date,
      venueName: value.venueName.trim(),
      venueAddress: value.venueAddress.trim(),
      rsvpEmail: value.rsvpEmail.trim(),
      attire: value.attire.trim(),
      events: value.events.map((event) => ({
        label: event.label.trim(),
        title: event.title.trim(),
        description: event.description.trim(),
      })),
    },
  };
}

function githubHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "invitationsite-admin",
  };
}

async function getGithubFile(token) {
  const response = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    headers: githubHeaders(token),
  });
  if (!response.ok) {
    return { response };
  }
  const file = await response.json();
  return {
    response,
    file,
    content: Buffer.from(file.content, "base64").toString("utf8"),
  };
}

function configProblem() {
  if (!process.env.ADMIN_USERNAME) {
    return "ADMIN_USERNAME is not configured in Netlify.";
  }
  if (!process.env.GITHUB_TOKEN) {
    return "GITHUB_TOKEN is not configured in Netlify.";
  }
  if (!process.env.SESSION_SECRET || Buffer.byteLength(process.env.SESSION_SECRET) < 32) {
    return "SESSION_SECRET must contain at least 32 bytes.";
  }
  return "";
}

export { validateInvitation };

export default async (request) => {
  if (request.method !== "GET" && request.method !== "PUT") {
    return jsonResponse({ error: "Method not allowed." }, 405, { Allow: "GET, PUT" });
  }
  const problem = configProblem();
  if (problem) {
    return jsonResponse({ error: problem }, 503);
  }
  if (!hasValidSession(request)) {
    return jsonResponse({ error: "Please sign in again." }, 401);
  }
  if (request.method === "PUT" && !hasSameOrigin(request)) {
    return jsonResponse({ error: "Request origin was not accepted." }, 403);
  }

  if (request.method === "GET") {
    try {
      const current = await getGithubFile(process.env.GITHUB_TOKEN);
      if (!current.response.ok) {
        console.error("GitHub invitation read failed with status", current.response.status);
        return jsonResponse({ error: `GitHub could not load invitation data (HTTP ${current.response.status}).` }, 502);
      }
      let data;
      try {
        data = JSON.parse(current.content);
      } catch {
        return jsonResponse({ error: "The invitation JSON in GitHub is invalid." }, 500);
      }
      return jsonResponse({ data });
    } catch (error) {
      console.error("GitHub invitation read failed.", error);
      return jsonResponse({ error: "GitHub could not be reached. Please try again." }, 502);
    }
  }

  const rawBody = await request.text();
  if (rawBody.length > 20_000) {
    return jsonResponse({ error: "Invitation data is too large." }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const { data, errors } = validateInvitation(body);
  if (errors) {
    return jsonResponse({ error: errors.join(" ") }, 400);
  }

  try {
    const current = await getGithubFile(process.env.GITHUB_TOKEN);
    if (!current.response.ok) {
      console.error("GitHub invitation read before update failed with status", current.response.status);
      return jsonResponse({ error: `GitHub could not prepare the update (HTTP ${current.response.status}).` }, 502);
    }

    const updateResponse = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        ...githubHeaders(process.env.GITHUB_TOKEN),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: "Update wedding invitation details",
        content: Buffer.from(`${JSON.stringify(data, null, 2)}\n`).toString("base64"),
        sha: current.file.sha,
        branch,
      }),
    });

    if (!updateResponse.ok) {
      console.error("GitHub invitation update failed with status", updateResponse.status);
      const status = updateResponse.status === 409 ? 409 : 502;
      const message = status === 409
        ? "The invitation changed on GitHub. Reload the editor and try again."
        : `GitHub could not save the invitation (HTTP ${updateResponse.status}).`;
      return jsonResponse({ error: message }, status);
    }

    const result = await updateResponse.json();
    return jsonResponse({
      saved: true,
      commitUrl: result.commit?.html_url || "",
      message: "Saved to GitHub. Netlify will publish the update after its deploy completes.",
    });
  } catch (error) {
    console.error("GitHub invitation update failed.", error);
    return jsonResponse({ error: "GitHub could not be reached. Please try again." }, 502);
  }
};

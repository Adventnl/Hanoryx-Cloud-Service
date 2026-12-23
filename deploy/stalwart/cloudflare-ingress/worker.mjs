const core = "urn:ietf:params:jmap:core";
const mail = "urn:ietf:params:jmap:mail";
const recipients = new Set([
  "support@musebase.net",
  "postmaster@musebase.net",
  "abuse@musebase.net",
]);

async function request(env, path, init) {
  const response = await env.STALWART.fetch(new URL(path, env.STALWART_URL), {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${env.STALWART_KEY}` },
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Stalwart returned HTTP ${response.status}`);
  return response.json();
}

async function jmap(env, name, args) {
  const { methodResponses } = await request(env, "/jmap/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      using: [core, mail],
      methodCalls: [[name, { accountId: env.STALWART_ACCOUNT, ...args }, "mail"]],
    }),
  });
  const [method, result] = methodResponses[0];
  if (method !== name) throw new Error(`Stalwart failed ${name}: ${result.type}`);
  return result;
}

export default {
  async email(message, env) {
    if (!recipients.has(message.to.toLowerCase())) {
      message.setReject("Unknown Musebase recipient");
      return;
    }

    const { list } = await jmap(env, "Mailbox/get", { properties: ["id", "role"] });
    const inbox = list.find((mailbox) => mailbox.role === "inbox");
    if (!inbox) throw new Error("Musebase support inbox is missing");

    const { blobId } = await request(
      env,
      `/jmap/upload/${encodeURIComponent(env.STALWART_ACCOUNT)}/`,
      {
        method: "POST",
        headers: { "Content-Type": "message/rfc822" },
        body: message.raw,
      },
    );
    if (!blobId) throw new Error("Stalwart did not return an uploaded message");

    const result = await jmap(env, "Email/import", {
      emails: { inbound: { blobId, mailboxIds: { [inbox.id]: true } } },
    });
    const error = result.notCreated?.inbound;
    if (error?.type === "alreadyExists") return;
    if (!result.created?.inbound?.id) {
      throw new Error(`Stalwart failed to import the message: ${error?.type ?? "unknown error"}`);
    }
  },
};

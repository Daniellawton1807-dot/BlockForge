// Minecraft-only logins that may do everything on the Minecraft page (stop, restart, console, messages, backups), and nothing anywhere else.
// Everyone else with a Minecraft-only login can only switch the server on. Names are matched without regard to capitals.
export const MC_FULL_USERS = ["aaron"];
export const mcFull = user => MC_FULL_USERS.includes(String(user || "").trim().toLowerCase());

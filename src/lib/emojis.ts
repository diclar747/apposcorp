// Emojis nativos del teléfono/computadora (sin imágenes ni servicios externos): se ven con la fuente del sistema.

export const EMOJI_CATEGORIES: { key: string; label: string; icon: string; emojis: string[] }[] = [
  {
    key: 'caras', label: 'Caras', icon: '😀',
    emojis: '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 😮‍💨 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 🫤 😟 🙁 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 🤡 👻 👽 🤖 💩'.split(' '),
  },
  {
    key: 'gestos', label: 'Gestos', icon: '👍',
    emojis: '👍 👎 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 🫵 👊 ✊ 🤛 🤜 🫶 👀 🧠 🗣️ 👤 👥 🧑‍🏫 👨‍🏫 👩‍🏫 🧑‍🎓 👨‍🎓 👩‍🎓 🧑‍💼 👨‍💼 👩‍💼 🧑‍💻 🙋 🙋‍♂️ 🙋‍♀️ 🤷 🤷‍♂️ 🤷‍♀️ 🙆 🙅 💁 🤦 🧏 🏃 🚶 💃 🕺'.split(' '),
  },
  {
    key: 'corazones', label: 'Corazones', icon: '❤️',
    emojis: '❤️ 🧡 💛 💚 💙 🩵 💜 🤎 🖤 🩶 🤍 💖 💗 💓 💞 💕 💘 💝 💟 ❣️ 💔 ❤️‍🔥 ❤️‍🩹 💌 💋 😻 💯 💢 💥 💫 💦 💨 🕊️'.split(' '),
  },
  {
    key: 'celebrar', label: 'Celebrar', icon: '🎉',
    emojis: '🎉 🎊 🥳 🎈 🎁 🎂 🍾 🥂 🏆 🥇 🥈 🥉 🏅 🎖️ 🎯 ⭐ 🌟 ✨ ⚡ 🔥 🚀 🎓 📣 📢 🔔 🎶 🎵 🎤 🎬 🎮 ⚽ 🏀 🎲 🧩'.split(' '),
  },
  {
    key: 'dinero', label: 'Finanzas', icon: '💰',
    emojis: '💰 💵 💴 💶 💷 💸 🪙 💳 🧾 🏦 🏧 💹 📈 📉 📊 🧮 💼 🗂️ 📁 📋 📝 🗒️ 📅 📆 ⏰ ⏳ ⌛ 🔑 🔐 🏠 🏢 🏪 🛒 🛍️ 📦 🚚 🤝 ⚖️ 🎯 💡 🧠 📌 📍 ✅ ☑️ ✔️ ❌ ❎ ⚠️ ❗ ❓ 💬 🗨️'.split(' '),
  },
  {
    key: 'objetos', label: 'Objetos', icon: '📚',
    emojis: '📚 📖 📕 📗 📘 📙 📓 📔 📒 📄 📃 📑 🔖 🖊️ ✏️ 🖍️ 📏 📐 ✂️ 📎 🖇️ 💻 🖥️ ⌨️ 🖱️ 📱 ☎️ 📞 📺 📷 📸 📹 🎥 🎧 🔊 🔇 🔋 🔌 💾 💿 🖨️ 🔍 🔎 🔬 🔭 🧪 🧲 ⚙️ 🔧 🔨 🛠️ 🧰 🎒 ☕ 🍵 🧃'.split(' '),
  },
  {
    key: 'naturaleza', label: 'Naturaleza', icon: '🌿',
    emojis: '🌞 🌝 🌛 🌜 🌚 🌈 ☀️ 🌤️ ⛅ 🌧️ ⛈️ 🌩️ ❄️ ☃️ 🌊 🌿 🍀 ☘️ 🌱 🌳 🌴 🌵 🌷 🌹 🌺 🌸 🌼 🌻 🍁 🍂 🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦅 🦉 🐝 🦋 🐢 🐍 🐬 🐳 🦈'.split(' '),
  },
  {
    key: 'comida', label: 'Comida', icon: '🍕',
    emojis: '🍎 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🌽 🥕 🥔 🍞 🥐 🧀 🥚 🍳 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🌮 🌯 🥗 🍝 🍜 🍣 🍱 🍦 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍿 🧉 🥤 🍺 🍷 🥃'.split(' '),
  },
  {
    key: 'simbolos', label: 'Símbolos', icon: '🔣',
    emojis: '✅ ❌ ⭕ 🛑 ⛔ 🚫 💯 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 ⬛ ⬜ ➕ ➖ ➗ ✖️ ♾️ 💲 ©️ ®️ ™️ 🔝 🔜 🆕 🆗 🆙 🆓 ℹ️ 🔁 🔄 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ 🔀 ⬆️ ⬇️ ⬅️ ➡️ ↩️ ↪️ 🇵🇾 🏳️ 🏁'.split(' '),
  },
];

/** Reacciones rápidas (como en WhatsApp). */
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '🔥'];

const RECENT_KEY = 'oscorp-emoji-recent';

export const getRecentEmojis = (): string[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((e) => typeof e === 'string').slice(0, 24) : [];
  } catch {
    return [];
  }
};

export const pushRecentEmoji = (emoji: string) => {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...getRecentEmojis().filter((e) => e !== emoji)].slice(0, 24)));
  } catch { /* navegador sin almacenamiento */ }
};

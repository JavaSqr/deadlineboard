export function registerStart({ bot, commands }) {
  function helpText() {
    const lines = commands.map((item) => `/${item.name}${item.usage ? ` ${item.usage}` : ''} - ${item.description}`);
    return `DeadlineBoard keeps the deadlines of your groups in one place.\n\n${lines.join('\n')}\n\nDates use Tashkent time: 2026-12-10 18:00 or 10.12.2026 18:00.`;
  }

  bot.command('start', (ctx) => ctx.reply(`Hello, ${ctx.user.full_name}!\n\n${helpText()}`));
  bot.command('help', (ctx) => ctx.reply(helpText()));
}

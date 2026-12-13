import type {
  ComposeDslContext,
  ComposeNode,
} from "../../../../../../types/v200/compose-dsl";

function buildTodaySummary() {
  const now = new Date();
  const hour = now.getHours();
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][now.getDay()];
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const greeting =
    hour < 6 ? "Late night mode" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const focus =
    hour < 12
      ? "Push the hardest thing first"
      : hour < 18
      ? "Wrap up what you are doing"
      : "Clear loose ends and leave room for tomorrow";
  const progress = Math.max(0, Math.min(100, Math.round((hour / 24) * 100)));
  return {
    title: `${month}/${day} ${weekday}`,
    greeting,
    focus,
    progress,
  };
}

function infoCard(
  ctx: ComposeDslContext,
  title: string,
  body: string
): ComposeNode {
  const { UI } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;

  return UI.Card(
    {
      fillMaxWidth: true,
      containerColor: colors.surface,
      elevation: 1,
    },
    UI.Column(
      {
        fillMaxWidth: true,
        padding: 14,
        spacing: 6,
      },
      [
        UI.Text({
          text: title,
          style: "titleMedium",
          color: colors.onSurface,
        }),
        UI.Text({
          text: body,
          style: "bodyMedium",
          color: colors.onSurfaceVariant,
        }),
      ]
    )
  );
}

export default function Screen(ctx: ComposeDslContext): ComposeNode {
  const { UI } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const summary = buildTodaySummary();

  return UI.LazyColumn(
    {
      fillMaxSize: true,
      padding: 16,
      spacing: 12,
    },
    [
      UI.Column(
        {
          fillMaxWidth: true,
          spacing: 6,
        },
        [
          UI.Text({
            text: "Today panel",
            style: "headlineMedium",
            color: colors.onSurface,
          }),
          UI.Text({
            text: "A real desktop widget example: a light summary on the desktop, tap in for the full page.",
            style: "bodyLarge",
            color: colors.onSurfaceVariant,
          }),
        ]
      ),
      infoCard(
        ctx,
        "Today status",
        `${summary.title}\n${summary.greeting}\nCurrent pace: ${summary.progress}%`
      ),
      infoCard(
        ctx,
        "What fits best now",
        summary.focus
      ),
      infoCard(
        ctx,
        "What this example verifies",
        "route only opens the full page after a tap; render separately provides the desktop widget rendering source."
      ),
      UI.Button({
        fillMaxWidth: true,
        text: "Refresh this render log",
        onClick: () => {
          console.log(
            `[today_hub] render refreshed: date=${summary.title}, progress=${summary.progress}`
          );
        },
      }),
    ]
  );
}


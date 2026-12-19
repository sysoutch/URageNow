# Runtime-importable games

Games are registered as declarative packages under the dashboard's **Games** view. The catalog records compatibility and enabled state separately for Discord, Telegram, Matrix, and WhatsApp. Import, enable/disable, and delete operations update the shared application data directory so the dashboard and messenger runtime see the same catalog.

An import file is a UTF-8 JSON object with this shape:

```json
{
  "manifest": {
    "id": "token-typing",
    "name": "Token Typing",
    "description": "Guess a hidden text-generation speed.",
    "version": "1.0.0",
    "runtimes": ["discord"],
    "gameType": "typing-speed"
  },
  "configuration": {
    "rounds": 5,
    "textMode": "sequential",
    "texts": [
      "A sample passage of at least twenty words for the first animated typing round. Every player watches the same preview and estimates how many tokens appear each second.",
      "A different sample passage of at least twenty words for the next round. The dashboard can edit, add, or remove passages after the package has been installed."
    ]
  }
}
```

The current package cap is 128 KiB; IDs are lowercase slugs; two game types are implemented: `typing-speed`, with 1–10 rounds and 1–30 texts, and `animal-racing`, with 1–10 rounds and 1–10 rosters of 3–8 racers each. Each text needs 20–100 words and at most 600 characters; shorter text makes the hidden typing speed impossible to judge. `textMode` may be `sequential` (in list order, looping), `random` (independent choice, repeats possible), or `shuffle` (all texts used once before reshuffling). Existing packages with one `text` remain valid and behave as a one-item sequential list. Racing packages set `rounds` (1–10), `rosterMode` (`sequential`, `random`, or `shuffle`), `houseFee` (0–30 percent), `bonusPool` (0–100,000 credits), and `rosters`. Each roster declares `species` (`horse`, `penguin`, or `emu`); every racer needs a unique name, a `#rrggbb` `color`, and a `power` from 1–10 that sets its win chance. Packages saved before `species` was added infer it from conventional Penguin/Emu roster labels and otherwise use horses. In the dashboard, open **Games → Installed games → Edit texts** for typing packages or **Games → Installed games → Edit rosters** for racing packages to edit the installed copy; saving does not change games already in progress. A package cannot execute JavaScript or access the bot process. Additional mechanics require a reviewed adapter in the target runtime before packages of that type can run. A package may declare multiple compatible runtimes, but each runtime must implement its `gameType` and be enabled explicitly.

All Discord games follow the same rules for messages. A round has **one public message**; every bet, guess or poker decision edits it (`liveGameMessage.ts` queues the edits and combines the ones that arrive together), and private answers only go to the player who acted. A finished round keeps its message as the result, without buttons, and the next round starts below it. Pictures are drawn as SVG and rasterized by Sharp (`gameArt.ts`, `racingArt.ts`, `typingArt.ts`, `holdemArt.ts`); animations are assembled by FFmpeg, stay below 7 MiB, and leave no temporary frames. Final results show a podium with the players' avatars and every player's entries, split across messages at Discord's limits. `npx tsx scripts/preview-discord-games.ts <folder> [filter]` writes all pictures to a folder.

Token Typing (`typing-speed`) hides a speed of 5–150 tokens per second, counts 1 word as 1.3 tokens, and scores each player's percentage error independently. `/game` opens the enabled package picker and the host chooses the round count; the text comes from the dashboard's saved list. The round's message lists who has guessed, never what. Only the host can reveal: the animation is then replaced by a speedometer with the real speed and the guesses.

Derby Lab (`animal-racing`) starts from `/game`; the host picks horses, penguins, or emus from the species in the saved rosters and sets 1–10 rounds. Each round draws only from rosters for that species in the configured `rosterMode`. The round's message shows the racers with their win chance and strength (`power` raised to 2.3, so a strong racer is favoured but never guaranteed), who has bet, and the purse. **Place a bet** opens a private racer menu and then a modal for 1–1,000,000 whole credits; the private menu is edited with the player's bets. A player may back several racers, and choosing the same racer again changes that bet. **My bets and odds** privately shows the stakes per racer and what each pays now. Only the host can start the race or cancel. A winning credit returns `(total staked + bonus pool) × (1 − houseFee%)` divided by the total staked on the winner; every losing bet loses its stake. The race is posted as an animation of about 14 seconds, and its message gets the result after the first playback. If FFmpeg is missing, the round is settled without the animation.

Ultimate Texas Hold'em (`ultimate-texas-holdem`) opens from `/game` with two menus of the package's `anteOptions`, **Against other players** and **Everyone against the dealer**, and 1–20 hands, then posts a public table.

Against other players (`playersPokerTable.ts` has the rules, `playersPokerGame.ts` the Discord side), 2–6 players play Texas Hold'em for one pot. Everyone pays the ante, the first turn moves on every hand, and there is a betting round before the flop and after the flop, turn and river. In turn, a player checks or calls, raises by one ante (two from the turn on) or by the pot, or folds; a round allows three raises, because there are no chip stacks. The buttons carry a turn number, so one pressed before a raise never pays the new price. A player who does not answer within 90 seconds checks if that is free, folds otherwise, and leaves the table. Cards are only shown when the last betting round was called; equal hands split the pot. A hand the host ends early does not count.

Against the dealer, up to six players use **Take a seat** or **Seat with blind**; the host deals. **My cards** shows a player's two hole cards in a message only they can see, with their decisions: **Play** (3× ante), **Call** (1×) or **Fold**, then **Bet** (2×) or **Check** once they see the five table cards. The public table turns the table cards over when nobody decides blind any more, and the dealer's cards when every player has settled. Players who sit down during a hand wait for the next one. The host can finish a hand for players who do not answer (they fold, or check after Play or Call), and leaving settles a running hand the same way. The dealer qualifies with an Ace or King high; a non-qualifying dealer pushes the ante and loses Play, Bet, and Blind even money. The Trips paytable is configurable, but no seat places a Trips side bet yet. Several tables can run at the same time.



Discord routes every game interaction to the adapter registered for the `gameType` of the installed package, and each adapter independently ignores interactions owned by another game type; an adapter never answers on behalf of a foreign game, so an invalid package configuration returns one private failure notice instead of a generic error. `scripts/check-discord-games.ts` plays all three games from the menu to the results on `scripts/fakeDiscord.ts`, a stand-in channel that enforces Discord's own rules: one first response per interaction, follow-ups only after it, valid components, labelled modal inputs, and message limits. It runs inside `check:games`; set `GAME_TRANSCRIPT` to a folder to keep the messages and pictures.

Discord application commands are not published automatically when the bot starts. After adding or changing a slash command, run `npm --prefix bots/discord-bot run register` with the bot token and client ID configured. Existing command-settings files are migrated to enable newly added commands once; later dashboard toggles are preserved.

The Discord GIF renderer requires FFmpeg at the configured `FFMPEG_EXECUTABLE_PATH` and Sharp. It uses a ready frame, speed-dependent typing frames, and a completed hold so fast rounds remain visible. It rejects output larger than 7 MiB and removes temporary frame files after success or failure. Invalid, unsupported, duplicate, oversized, or incompatible packages are rejected by the dashboard API. Disabling or deleting a package ends its active game sessions on their next interaction. Session state is process-local and expires after 15 minutes; a bot restart ends active games.

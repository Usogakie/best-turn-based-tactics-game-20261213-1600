# Emberline Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Usogakie/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Usogakie/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**6 maps, 5 named heroes, 6 enemy kinds, burning peat, and one boiler to defend.**

The peat is burning, the Ashen Covenant is ringing its station bell, and one
steam line still runs through the mire. You command the Emberline Company —
five named heroes holding the last railway across six campaign maps, each
with a different objective.

## The campaign

| # | Map | Objective |
|---|-----|-----------|
| 1 | Ashes on the Siding | Rout the raiders |
| 2 | Defend the Boiler | Protect the boiler for 8 turns |
| 3 | The Signal Tower | Seize the tower tile |
| 4 | Escort the Engineer | Walk Pell to the refuge gate |
| 5 | Night of Cinders | Survive 6 turns (reinforcements!) |
| 6 | The Covenant Warden | Kill the boss |

## The five heroes

- **Wren Halloway**, Signal Ranger — bow range 2–3, *Signal Flare* stuns.
- **Bram Tallow**, Boiler-Knight — tank, *Boiler Slam* hits all neighbours and shields him.
- **Sable Quist**, Ember Alchemist — *Cinder Bomb* burns a group.
- **Odile March**, Field Chirurgeon — *Triage* heals and cleanses.
- **Fenn Corvath**, Rail Runner — *Second Wind* lets him act twice.

Against them: Ash Thralls, Cinder Archers, Mire Hounds, flying Smoke
Wraiths, healing Pyre Acolytes, and the Covenant Warden, whose station bell
wounds every third turn.

## Systems

- Grid tactics with terrain costs: char-pine woods (+20 avoid), mire water
  (slow), rail beds (fast), cinder rises (+2 def, +10 hit), burning peat
  (3 damage a turn), basalt walls.
- Blue movement range, red weapon range, and an exact combat forecast
  (damage / hit % / crit % / counterattack) before you commit.
- Counterattacks, criticals, Burn / Stun / Shield status, ability cooldowns,
  potions, undo-move, XP and level-ups that persist between maps.
- Gold economy with a refit shop (potions, +HP tonics, +ATK whetstones),
  three difficulties (Ember / The Line / Inferno), optional permadeath,
  six feats, company score, and a localStorage campaign save.
- Enemy AI that seeks cover, focus-fires the boiler and the engineer,
  heals its wounded, and advances when out of range.
- Procedural WebAudio sound (mutable), keyboard + mouse + touch,
  tutorial/help overlay, and a campaign map screen.

## How to play

Click a hero, click a blue tile to move, then Attack / Ability / Potion /
Wait. Keys: WASD or arrows move the cursor, Enter selects, Tab cycles
heroes, Space ends the turn, Esc cancels.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Static files only — `game/index.html` plus vanilla JS/CSS, no build step,
no network requests, no libraries. Hand-in: `MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts`
copies `game/` and `screenshots/` out and writes `dossier.json`.

MIT licensed. An original game: every name, map, and line of code is its own.

---
<sub>Entered on [make.fun](https://make.fun/?ref=nc97zkkt&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>

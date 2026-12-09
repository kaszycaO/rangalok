# Serwer meczów Fal: własna symulacja, WebSockety i osobny proces

Mecz Fal liczy serwer: symuluje cały mecz, a klient przewiduje tylko ruch własnej postaci (`Fale-multiplayer.md` §11). Serwer nie ma Phasera, a w Poziomach ruch i kolizje z Terenem liczy dziś Phaser Arcade. Dlatego Fale dostają **własną symulację** w `src/sim`: ten sam kod działa w przeglądarce i w Node, bez renderowania, ze stałym krokiem 60 Hz i losowością z ziarna meczu. Mecze obsługuje **własny serwer na WebSocketach** (pakiet `ws`) w **osobnym procesie** `server/match.ts` obok API kont.

## Considered Options

- **Phaser bez renderowania na serwerze** (jsdom): mniej przepisywania, ale ciężki, kruchy w Node i bez gwarancji, że klient przewidzi ruch dokładnie tak jak serwer.
- **Własna fizyka od razu także w fabule**: jeden kod ruchu od początku, ale z ryzykiem zmiany wyczucia ruchu w gotowych Poziomach przed premierą Fal.
- **Colyseus**: gotowe pokoje i synchronizacja stanu, ale jego model stanu (schema) słabo pasuje do przewidywania z rekoncyliacją, a Poczekalnie i tak mają własne reguły (kody, Szybka gra, powrót po rozłączeniu).
- **Mecze w procesie API**: najprostsze wdrożenie, ale pętla 60 Hz kilku meczów opóźniałaby logowanie i zapisy.

## Consequences

- Fabuła na razie zostaje na Arcade. Fizyka Fal odtwarza jej wzory (grawitacja i przyspieszenie, liniowy opór, limit prędkości, kolizje z siatką Terenu) i te same stałe z `config/gameplay.ts`, więc ruch w obu trybach ma to samo wyczucie. Przeniesienie fabuły na `src/sim` to osobna decyzja na później.
- Reguły niezależne od silnika (`core/jump.ts`, `core/dash.ts`, mózgi wampirów, `random.ts`) są wspólne. Wszystko, co importuje `src/sim`, musi działać w Node: bez Phasera i DOM, importy z rozszerzeniem `.ts`.
- Losowość symulacji płynie tylko z ziarna meczu, nigdy z `Math.random`.
- Proces meczów sprawdza sesję i zapisuje wyniki w tej samej bazie SQLite co API (tryb WAL dopuszcza kilka procesów). Ranking zapisuje wyłącznie on.
- Protokół ma numer wersji w `hello`; niezgodny klient dostaje „Zaktualizuj grę”.

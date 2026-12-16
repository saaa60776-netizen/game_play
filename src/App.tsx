import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type Status } from "./game/engine";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [status, setStatus] = useState<Status>("ready");
  const [score, setScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [best, setBest] = useState(0);
  const [muted, setMuted] = useState(false);
  const [newRecord, setNewRecord] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const game = new Game(canvas, {
      onStatus: (s, sc, co) => {
        setStatus(s);
        setScore(sc);
        setCoins(co);
        if (s === "over") {
          setNewRecord(sc > 0 && sc >= game.best);
        }
        setBest(game.best);
      },
    });
    gameRef.current = game;
    setBest(game.best);
    game.run();

    const onResize = () => game.resize();
    window.addEventListener("resize", onResize);
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);

    const down = (e: KeyboardEvent) => {
      if (["Space", "ArrowUp", "ArrowDown", "KeyW", "KeyS"].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "KeyM") {
        game.muted = !game.muted;
        setMuted(game.muted);
        return;
      }
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW" || e.code === "Enter") {
        if (game.status === "playing") game.jump();
        else if (game.status === "ready" || performance.now() - game.overAt > 500) game.start();
      } else if (e.code === "ArrowDown" || e.code === "KeyS") {
        game.duck(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") game.releaseJump();
      if (e.code === "ArrowDown" || e.code === "KeyS") game.duck(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      game.destroy();
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const startGame = useCallback(() => gameRef.current?.start(), []);

  const tapCanvas = () => {
    const g = gameRef.current;
    if (!g) return;
    if (g.status === "playing") g.jump();
  };

  const toggleMute = () => {
    const g = gameRef.current;
    if (!g) return;
    g.muted = !g.muted;
    setMuted(g.muted);
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#1e1b4b_0%,_#0b1020_60%)] flex flex-col items-center px-3 py-4 sm:py-8">
      {/* Header */}
      <header className="w-full max-w-4xl flex items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-black tracking-wide bg-gradient-to-r from-amber-300 via-rose-400 to-fuchsia-400 bg-clip-text text-transparent">
            NHOR SOKEA RUN
          </h1>
          <p className="text-sm sm:text-base text-indigo-200/80 font-semibold">ហ្គេមរត់ដ៏សប្បាយ</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex flex-col items-end leading-tight">
            <span className="text-[11px] uppercase tracking-widest text-indigo-300/70">Admin</span>
            <span className="font-display text-sm text-amber-300">NHOR SOKEA</span>
          </div>
          <button
            onClick={toggleMute}
            className="h-10 w-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-xl transition"
            aria-label="សំឡេង"
            title="បិទ/បើកសំឡេង (M)"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
      </header>

      {/* Game */}
      <main className="w-full max-w-4xl">
        <div className="relative rounded-2xl overflow-hidden border-4 border-indigo-400/30 shadow-2xl shadow-indigo-900/60 bg-black">
          <canvas
            ref={canvasRef}
            onPointerDown={tapCanvas}
            className="block w-full touch-none"
            style={{ aspectRatio: "900 / 400" }}
          />

          {status === "ready" && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
              <div className="pop text-center px-4">
                <div className="floaty font-display text-3xl sm:text-5xl font-black text-white drop-shadow-[0_4px_0_rgba(0,0,0,0.5)]">
                  NHOR SOKEA <span className="text-amber-300">RUN</span>
                </div>
                <p className="mt-2 text-sm sm:text-lg font-semibold text-indigo-100">រត់ លោត គេចចៀស ហើយប្រមូលកាក់!</p>
                <button
                  onClick={startGame}
                  className="mt-4 sm:mt-6 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-8 py-3 sm:px-10 sm:py-4 text-lg sm:text-2xl font-extrabold text-slate-900 shadow-[0_6px_0_#b45309] active:translate-y-1 active:shadow-[0_2px_0_#b45309] transition"
                >
                  ▶ ចាប់ផ្តើម
                </button>
                <p className="mt-3 text-xs sm:text-sm text-indigo-200/90">
                  ចុច <kbd className="rounded bg-white/20 px-2 py-0.5">Space</kbd> ដើម្បីចាប់ផ្តើម
                </p>
              </div>
            </div>
          )}

          {status === "over" && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
              <div className="pop text-center px-4">
                <div className="text-3xl sm:text-5xl font-extrabold text-rose-400 drop-shadow-[0_4px_0_rgba(0,0,0,0.5)]">
                  អ្នកចាញ់ហើយ!
                </div>
                {newRecord && (
                  <div className="mt-2 inline-block rounded-full bg-amber-300 px-4 py-1 text-sm font-extrabold text-slate-900 animate-pulse">
                    🏆 កំណត់ត្រាថ្មី!
                  </div>
                )}
                <div className="mt-3 sm:mt-4 flex items-stretch justify-center gap-2 sm:gap-3">
                  <Stat label="ពិន្ទុ" value={score} />
                  <Stat label="កាក់" value={coins} />
                  <Stat label="ខ្ពស់បំផុត" value={best} />
                </div>
                <button
                  onClick={startGame}
                  className="mt-4 sm:mt-6 rounded-2xl bg-gradient-to-b from-emerald-300 to-emerald-500 px-8 py-3 sm:px-10 sm:py-4 text-lg sm:text-2xl font-extrabold text-slate-900 shadow-[0_6px_0_#047857] active:translate-y-1 active:shadow-[0_2px_0_#047857] transition"
                >
                  ↻ លេងម្តងទៀត
                </button>
                <p className="mt-3 text-xs sm:text-sm text-indigo-200/90">ឬចុច Space</p>
              </div>
            </div>
          )}
        </div>

        {/* Touch controls */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:hidden">
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              const g = gameRef.current;
              if (!g) return;
              if (g.status !== "playing") g.start();
              else g.jump();
            }}
            onPointerUp={() => gameRef.current?.releaseJump()}
            onPointerLeave={() => gameRef.current?.releaseJump()}
            className="touch-none h-20 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 text-2xl font-extrabold shadow-[0_6px_0_#1e3a8a] active:translate-y-1 active:shadow-[0_2px_0_#1e3a8a]"
          >
            ⬆ លោត
          </button>
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              gameRef.current?.duck(true);
            }}
            onPointerUp={() => gameRef.current?.duck(false)}
            onPointerLeave={() => gameRef.current?.duck(false)}
            onPointerCancel={() => gameRef.current?.duck(false)}
            className="touch-none h-20 rounded-2xl bg-gradient-to-b from-fuchsia-400 to-purple-600 text-2xl font-extrabold shadow-[0_6px_0_#581c87] active:translate-y-1 active:shadow-[0_2px_0_#581c87]"
          >
            ⬇ ឱន
          </button>
        </div>

        {/* Instructions */}
        <section className="mt-5 grid gap-3 sm:grid-cols-3 text-sm">
          <Tip icon="⬆️" title="លោត (លោតពីរដង)" text="ចុច Space / ព្រួញឡើង / ប៉ះអេក្រង់។ ចុចជាប់ឱ្យលោតខ្ពស់។" />
          <Tip icon="⬇️" title="ឱន" text="ចុចព្រួញចុះ ឬ S ដើម្បីឱនគេចបក្សី។ ចុចពេលលោតដើម្បីធ្លាក់លឿន។" />
          <Tip icon="🪙" title="ប្រមូលកាក់" text="កាក់ម្តង +10 ពិន្ទុ។ ល្បឿនកាន់តែលឿនតាមចម្ងាយ!" />
        </section>
      </main>

      <footer className="mt-8 text-center text-sm text-indigo-200/70">
        <p>
          បង្កើតដោយ <span className="font-display text-amber-300">Admin NHOR SOKEA</span> 🎮
        </p>
        <p className="text-xs mt-1 text-indigo-300/50">ចុច M ដើម្បីបិទ/បើកសំឡេង</p>
      </footer>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-[84px] sm:min-w-[110px] rounded-xl bg-white/10 border border-white/15 px-3 py-2">
      <div className="text-[11px] sm:text-xs text-indigo-200">{label}</div>
      <div className="font-display text-xl sm:text-3xl font-black text-white">{value}</div>
    </div>
  );
}

function Tip({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
      <div className="flex items-center gap-2 font-bold text-amber-200">
        <span className="text-xl">{icon}</span>
        {title}
      </div>
      <p className="mt-1 text-indigo-100/80 leading-relaxed">{text}</p>
    </div>
  );
}

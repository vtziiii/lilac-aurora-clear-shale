import { Component, Suspense, useRef, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import type { Settings } from "@/lib/weld/data";
import type { CamMode } from "@/lib/weld/frame";
import { weldInput } from "@/lib/weld/input";
import type { WeldResult } from "@/lib/weld/score";
import { HudApi, WeldWorld } from "@/components/weld/WeldWorld";

class ViewError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="viewport-loading">
          Não foi possível abrir a vista 3D neste navegador.
        </div>
      );
    }
    return this.props.children;
  }
}

export function Viewport({
  settings,
  phase,
  camMode,
  onCam,
  onFinish,
}: {
  settings: Settings;
  phase: "setup" | "running" | "done";
  camMode: CamMode;
  onCam: (mode: CamMode) => void;
  onFinish: (result: WeldResult) => void;
}) {
  const hud = useRef<HudApi>({
    arcMarker: null,
    arcLabel: null,
    time: null,
    speed: null,
    cover: null,
    status: null,
    lens: null,
    title: null,
  });

  return (
    <div className="viewport">
      <ViewError>
        <Suspense fallback={<div className="viewport-loading">Preparando a bancada…</div>}>
          <Canvas
            shadows
            dpr={[1, 1.6]}
            camera={{ fov: 36, near: 0.05, far: 30, position: [0, 1.35, 0.7] }}
            gl={{ antialias: true, toneMapping: 4 }}
          >
            <WeldWorld
              settings={settings}
              phase={phase}
              camMode={camMode}
              hud={hud}
              onFinish={onFinish}
            />
          </Canvas>
        </Suspense>
      </ViewError>
      <div
        className="lens"
        ref={(node) => {
          hud.current.lens = node;
        }}
      />
      <div className="cam-bar">
        {(
          [
            ["work", "Trabalho"],
            ["side", "Lateral"],
            ["detail", "Detalhe"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={camMode === id ? "btn on" : "btn"}
            disabled={phase === "running"}
            onClick={() => onCam(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="hud">
        <div className="hud-top">
          <div
            className="chip"
            ref={(node) => {
              hud.current.title = node;
            }}
          >
            Bancada
          </div>
        </div>
        <div className="hud-bottom">
          <div
            className="chip"
            ref={(node) => {
              hud.current.time = node;
            }}
          />
          <div>
            <div
              className="warn"
              ref={(node) => {
                hud.current.status = node;
              }}
            />
            <div
              className="chip"
              ref={(node) => {
                hud.current.speed = node;
              }}
            />
          </div>
          <div
            className="chip"
            ref={(node) => {
              hud.current.cover = node;
            }}
          />
        </div>
      </div>
      <div className="arc-gauge">
        <small>LONGO</small>
        <div className="arc-track">
          <div className="arc-good" />
          <div
            className="arc-marker"
            ref={(node) => {
              hud.current.arcMarker = node;
            }}
          />
        </div>
        <small>CURTO</small>
        <b
          ref={(node) => {
            hud.current.arcLabel = node;
          }}
        >
          4.0 mm
        </b>
      </div>
      <div className="touch-arc">
        <button
          type="button"
          className="btn"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            weldInput.btnCloser = true;
            weldInput.nudge -= 0.62;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* ignore */
            }
          }}
          onPointerUp={() => {
            weldInput.btnCloser = false;
          }}
          onPointerCancel={() => {
            weldInput.btnCloser = false;
          }}
        >
          Aproximar
        </button>
        <button
          type="button"
          className="btn"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            weldInput.btnFarther = true;
            weldInput.nudge += 0.62;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* ignore */
            }
          }}
          onPointerUp={() => {
            weldInput.btnFarther = false;
          }}
          onPointerCancel={() => {
            weldInput.btnFarther = false;
          }}
        >
          Afastar
        </button>
      </div>
    </div>
  );
}

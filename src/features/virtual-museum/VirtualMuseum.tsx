import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import { exhibits, type MuseumExhibit } from "./exhibits";
import "./museum.css";

const museumApiUrl = (import.meta.env["VITE_MUSEUM_API_URL"] as string | undefined)?.trim();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMuseumExhibit(value: unknown): value is MuseumExhibit {
  if (!isRecord(value)) return false;
  const { position, impact, documents } = value;
  return (
    typeof value["id"] === "string" &&
    typeof value["title"] === "string" &&
    typeof value["subtitle"] === "string" &&
    typeof value["year"] === "string" &&
    typeof value["category"] === "string" &&
    typeof value["description"] === "string" &&
    typeof value["color"] === "string" &&
    Array.isArray(impact) &&
    impact.every((entry) => typeof entry === "string") &&
    Array.isArray(documents) &&
    documents.every(
      (entry) =>
        isRecord(entry) && typeof entry["label"] === "string" && typeof entry["url"] === "string",
    ) &&
    Array.isArray(position) &&
    position.length === 3 &&
    position.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate))
  );
}

function Exhibit({
  item,
  onSelect,
}: {
  item: MuseumExhibit;
  onSelect: (x: MuseumExhibit) => void;
}) {
  return (
    <group position={item.position}>
      <mesh position={[0, 0, -0.12]}>
        <boxGeometry args={[2.2, 1.7, 0.18]} />
        <meshStandardMaterial color="#10243a" roughness={0.82} />
      </mesh>
      <mesh>
        <planeGeometry args={[1.95, 1.45]} />
        <meshStandardMaterial color={item.color} emissive={item.color} emissiveIntensity={0.12} />
      </mesh>
      <Html position={[0, 0, 0.04]} center distanceFactor={5} transform>
        <button className="museum-exhibit-sign" onClick={() => onSelect(item)}>
          <span>{item.category}</span>
          <strong>{item.title}</strong>
          <small>اضغط لقراءة التقرير</small>
        </button>
      </Html>
      <pointLight position={[0, 1.2, 1]} intensity={0.5} distance={4} color={item.color} />
    </group>
  );
}
const touchMove = { forward: 0 };
function WalkController() {
  const { camera, gl } = useThree();
  const pressed = useRef(new Set<string>());
  useEffect(() => {
    const el = gl.domElement;
    let last: { x: number; y: number } | null = null;
    const euler = new THREE.Euler(0, 0, 0, "YXZ");
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") last = { x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!last) return;
      euler.setFromQuaternion(camera.quaternion);
      euler.y += (e.clientX - last.x) * 0.005;
      euler.x = THREE.MathUtils.clamp(euler.x + (e.clientY - last.y) * 0.004, -1.2, 1.2);
      camera.quaternion.setFromEuler(euler);
      last = { x: e.clientX, y: e.clientY };
    };
    const up = () => {
      last = null;
    };
    el.style.touchAction = "none";
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [camera, gl]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => pressed.current.add(e.key.toLowerCase());
    const up = (e: KeyboardEvent) => pressed.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
  useFrame((_, delta) => {
    const keys = pressed.current;
    const speed = 3.2 * Math.min(delta, 0.04);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
    if (keys.has("w") || keys.has("arrowup")) camera.position.addScaledVector(forward, speed);
    if (keys.has("s") || keys.has("arrowdown")) camera.position.addScaledVector(forward, -speed);
    if (touchMove.forward) camera.position.addScaledVector(forward, speed * touchMove.forward);
    if (keys.has("d")) camera.position.addScaledVector(right, speed);
    if (keys.has("a")) camera.position.addScaledVector(right, -speed);
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -7.7, 7.7);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -11.5, 6.5);
    camera.position.y = 1.65;
  });
  return null;
}
function Gallery({
  items,
  onSelect,
}: {
  items: MuseumExhibit[];
  onSelect: (x: MuseumExhibit) => void;
}) {
  return (
    <>
      <WalkController />
      <color attach="background" args={["#081521"]} />
      <fog attach="fog" args={["#081521", 12, 29]} />
      <ambientLight intensity={0.8} />
      <hemisphereLight args={["#d8e5ee", "#172333", 1.1]} />
      <directionalLight position={[4, 9, 5]} intensity={1.3} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -2]}>
        <planeGeometry args={[18, 24]} />
        <meshStandardMaterial color="#705b43" roughness={0.9} />
      </mesh>
      <mesh position={[0, 3.8, -13]}>
        <boxGeometry args={[18, 7.6, 0.5]} />
        <meshStandardMaterial color="#123047" />
      </mesh>
      <mesh position={[-9, 3.8, -2]}>
        <boxGeometry args={[0.5, 7.6, 22]} />
        <meshStandardMaterial color="#123047" />
      </mesh>
      <mesh position={[9, 3.8, -2]}>
        <boxGeometry args={[0.5, 7.6, 22]} />
        <meshStandardMaterial color="#123047" />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[-7 + (i % 4) * 4.65, 1.8, -10 + Math.floor(i / 4) * 9]}>
          <cylinderGeometry args={[0.28, 0.36, 3.6, 12]} />
          <meshStandardMaterial color="#b69a68" />
        </mesh>
      ))}
      {items.map((x) => (
        <Exhibit key={x.id} item={x} onSelect={onSelect} />
      ))}
      {typeof window !== "undefined" && !window.matchMedia("(pointer: coarse)").matches && (
        <PointerLockControls selector=".museum-enter" />
      )}
    </>
  );
}
function Report({ item, onClose }: { item: MuseumExhibit; onClose: () => void }) {
  return (
    <aside className="museum-report" dir="rtl">
      <button className="museum-close" onClick={onClose}>
        ×
      </button>
      <span className="museum-kicker">ملف إنجاز موثق · {item.category}</span>
      <h2>{item.title}</h2>
      <p>{item.subtitle}</p>
      <div className="museum-meta">
        <span>السنة</span>
        <strong>{item.year}</strong>
      </div>
      <h3>نبذة عن الإنجاز</h3>
      <p>{item.description}</p>
      <h3>الأثر والمخرجات</h3>
      <ul>
        {item.impact.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
      <h3>الوثائق المرتبطة</h3>
      {item.documents.length ? (
        item.documents.map((d) => (
          <a key={d.url} href={d.url} target="_blank" rel="noreferrer">
            {d.label}
          </a>
        ))
      ) : (
        <p className="museum-empty">لم تُضف وثائق لهذا المعروض بعد.</p>
      )}
      <p className="museum-note">تُعرض المعلومات النهائية بعد مراجعتها واعتماد مصادرها.</p>
    </aside>
  );
}
export default function VirtualMuseum() {
  const [selected, setSelected] = useState<MuseumExhibit | null>(null);
  const [entered, setEntered] = useState(false);
  const [items, setItems] = useState<MuseumExhibit[]>(museumApiUrl ? [] : exhibits);
  const [dataStatus, setDataStatus] = useState<"local" | "loading" | "ready" | "error">(
    museumApiUrl ? "loading" : "local",
  );
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!museumApiUrl) return;
    const controller = new AbortController();
    setDataStatus("loading");

    void (async () => {
      try {
        const response = await fetch(`${museumApiUrl.replace(/\/+$/, "")}/api/museum/exhibits`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Museum data service returned ${response.status}`);
        const payload: unknown = await response.json();
        if (!Array.isArray(payload) || !payload.every(isMuseumExhibit)) {
          throw new Error("Museum data service returned invalid exhibit data");
        }
        setItems(payload);
        setDataStatus("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Museum exhibit data could not be loaded:", error);
        setDataStatus("error");
      }
    })();

    return () => controller.abort();
  }, [retryCount]);

  const retry = () => setRetryCount((current) => current + 1);

  return (
    <main className="virtual-museum" dir="rtl">
      <header className="museum-topbar">
        <div>
          <span className="museum-mark">ف ز</span>
          <div>
            <strong>متحف إنجازات التجمع</strong>
            <small>أرشيف مؤسسي تفاعلي</small>
          </div>
        </div>
        <a href="/" className="museum-back">
          العودة إلى المنصة
        </a>
      </header>
      <section className="museum-stage">
        <div className="museum-canvas" data-testid="museum-canvas">
          <Canvas
            onCreated={({ gl }) =>
              gl.domElement.parentElement
                ?.closest(".museum-canvas")
                ?.setAttribute("data-scene-ready", "true")
            }
            camera={{ position: [0, 1.65, 7], fov: 68 }}
            dpr={[1, 1.5]}
            gl={{ antialias: true, powerPreference: "high-performance" }}
          >
            <Suspense fallback={null}>
              <Gallery items={items} onSelect={setSelected} />
            </Suspense>
          </Canvas>
        </div>
        {!entered && (
          <div className="museum-welcome">
            <span>AL-FAW ZAKHO · VIRTUAL ARCHIVE</span>
            <h1>ذاكرة الإنجاز، مساحة للاستكشاف</h1>
            <p>تجوّل بين القاعات، اقترب من المعروضات، وافتح تقاريرها ووثائقها.</p>
            <button className="museum-enter" onClick={() => setEntered(true)}>
              ابدأ زيارة المتحف
            </button>
            <small>الكمبيوتر: WASD للحركة · الفأرة للنظر · الهاتف: اسحب للنظر وأزرار للحركة</small>
          </div>
        )}
        {entered && (
          <div className="museum-touch" aria-label="أزرار الحركة">
            {(
              [
                [1, "تقدّم ▲"],
                [-1, "تراجع ▼"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                onPointerDown={() => {
                  touchMove.forward = v;
                }}
                onPointerUp={() => {
                  touchMove.forward = 0;
                }}
                onPointerLeave={() => {
                  touchMove.forward = 0;
                }}
                onPointerCancel={() => {
                  touchMove.forward = 0;
                }}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        {dataStatus === "loading" && <p role="status">جار تحميل بيانات المتحف...</p>}
        {dataStatus === "error" && (
          <div role="alert">
            <p>تعذر تحميل بيانات المتحف من خدمة البيانات.</p>
            <button onClick={retry}>إعادة المحاولة</button>
          </div>
        )}
        <div className="museum-hud">
          <span>● متحف افتراضي</span>
          <span>
            {items.length} {dataStatus === "local" ? "معروضات تجريبية" : "معروضات"}
          </span>
        </div>
        {selected && <Report item={selected} onClose={() => setSelected(null)} />}
      </section>
    </main>
  );
}

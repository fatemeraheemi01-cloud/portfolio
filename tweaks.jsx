const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "material": "frosted",
  "accent": "#0d6fff",
  "motion": "standard"
}/*EDITMODE-END*/;
const ACCENT_NAMES = { "#0d6fff": "blue", "#8b5ce0": "purple", "#e0862f": "orange", "#7d828c": "graphite" };
function TweaksApp() {
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  React.useEffect(() => {
    const b = document.body;
    [...b.classList].filter(c => c.startsWith("tw-")).forEach(c => b.classList.remove(c));
    b.classList.add("tw-mat-" + t.material, "tw-accent-" + (ACCENT_NAMES[t.accent] || "blue"), "tw-mo-" + t.motion);
  }, [t]);
  return (
    <React.Fragment>
    <span style={{ display: "none" }} data-tweaks-mounted="1"></span>
    <TweaksPanel>
      <TweakSection label="Material" />
      <TweakRadio label="Surfaces" value={t.material} options={["glass", "frosted", "solid"]} onChange={v => setTweak("material", v)} />
      <TweakSection label="System tint" />
      <TweakColor label="Accent" value={t.accent} options={Object.keys(ACCENT_NAMES)} onChange={v => setTweak("accent", v)} />
      <TweakSection label="Motion" />
      <TweakRadio label="Personality" value={t.motion} options={["calm", "standard", "playful"]} onChange={v => setTweak("motion", v)} />
    </TweaksPanel>
    </React.Fragment>
  );
}
ReactDOM.createRoot(document.getElementById("tweaks-root")).render(<TweaksApp />);

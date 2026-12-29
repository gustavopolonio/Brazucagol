"use client";

import { Bookmark, Check, Dices, Eye, Footprints, Lock, Minus, Plus, Scissors, Shirt, Smile, UserRound } from "lucide-react";
import { useId, useState, type ComponentType, type KeyboardEvent } from "react";

import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import type { ActionFeedback } from "@/lib/transfer-messages";

import { MAX_SHIRT_NUMBER, type Avatar3dAnimation, type Avatar3dConfig, type Avatar3dKit } from "./avatar3dConfig";
import {
  AVATAR_3D_BEARD_COLORS,
  AVATAR_3D_BEARD_OPTIONS,
  AVATAR_3D_BOOT_ACCENT_COLORS,
  AVATAR_3D_BOOT_COLORS,
  AVATAR_3D_BOOT_OPTIONS,
  AVATAR_3D_BUILD_OPTIONS,
  AVATAR_3D_CHEEK_OPTIONS,
  AVATAR_3D_EAR_OPTIONS,
  AVATAR_3D_EYEBROW_OPTIONS,
  AVATAR_3D_EYE_COLORS,
  AVATAR_3D_EYE_OPTIONS,
  AVATAR_3D_FOOT_OPTIONS,
  AVATAR_3D_GUARD_COLORS,
  AVATAR_3D_HAIR_COLORS,
  AVATAR_3D_HAIR_OPTIONS,
  AVATAR_3D_MOUTH_OPTIONS,
  AVATAR_3D_NOSE_OPTIONS,
  AVATAR_3D_SHIRT_OPTIONS,
  AVATAR_3D_SKIN_TONES,
  AVATAR_3D_SOCK_OPTIONS,
  isAvatar3dOptionOwned,
  type Avatar3dOption,
} from "./avatar3dOptions";
import { Avatar3dSavedAvatars } from "./Avatar3dSavedAvatars";
import { Avatar3dZoomPreview } from "./Avatar3dZoomPreview";

type EditorTab = "body" | "hair" | "face" | "beard" | "kit" | "boots" | "saved";

type Avatar3dEditorProps = {
  clubKit?: Avatar3dKit;
  isCaptain?: boolean;
  currentConfig: Avatar3dConfig;
  ownedOptionIds: string[];
  /** Without it, the options that the player does not own cannot be chosen. */
  onBuyOption?: (optionId: string) => void;
  onClose: () => void;
  onDraftChange: (draftConfig: Avatar3dConfig) => void;
  // A saved avatar is in use now, and also in the preview.
  onEquipped: () => void;
  // Returns why it was not saved: the editor then stays open. `null` when it was saved.
  onSave: (config: Avatar3dConfig) => Promise<ActionFeedback | null>;
  open: boolean;
  // Changes that were not saved the last time, to go on from there.
  restoredDraft: Avatar3dConfig | null;
  // Only with real data.
  showsSavedAvatars: boolean;
};

const EDITOR_TABS: Array<{ id: EditorTab; label: string; icon: ComponentType<{ className?: string; strokeWidth?: number }> }> = [
  { id: "body", label: "Corpo", icon: UserRound },
  { id: "hair", label: "Cabelo", icon: Scissors },
  { id: "face", label: "Rosto", icon: Smile },
  { id: "beard", label: "Barba", icon: Eye },
  { id: "kit", label: "Uniforme", icon: Shirt },
  { id: "boots", label: "Chuteiras", icon: Footprints },
];
const SAVED_AVATARS_TAB: (typeof EDITOR_TABS)[number] = { id: "saved", label: "Salvos", icon: Bookmark };

const PREVIEW_ANIMATIONS: Array<{ id: Avatar3dAnimation; label: string }> = [
  { id: "idle", label: "Parado" },
  { id: "run", label: "Correr" },
  { id: "celebrate", label: "Comemorar" },
];

function pickRandom<TValue>(values: readonly TValue[]): TValue {
  return values[Math.floor(Math.random() * values.length)];
}

function OptionGrid<TId extends string>({
  options,
  selectedId,
  ownedOptionIds,
  onSelect,
  onBuy,
}: Readonly<{
  options: Array<Avatar3dOption<TId>>;
  selectedId: TId;
  ownedOptionIds: string[];
  onSelect: (id: TId) => void;
  onBuy?: (id: TId) => void;
}>) {
  const ownedSet = new Set(ownedOptionIds);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {options.map((option) => {
        const isOwned = isAvatar3dOptionOwned(option, ownedSet);
        const isSelected = selectedId === option.id;
        return (
          <Button
            aria-pressed={isSelected}
            className={cn(
              "relative rounded-[14px] border bg-white px-3 py-4 text-left",
              isSelected
                ? "border-[var(--homepage-highlight-border)] ring-2 ring-[rgba(132,212,0,0.32)]"
                : "border-[var(--homepage-panel-divider)] hover:border-[var(--homepage-highlight-border)]",
            )}
            disabled={!isOwned && !onBuy}
            key={option.id}
            onClick={() => {
              // Mock purchase until the store API exists (#34/#42): buying also selects the item.
              if (!isOwned) onBuy?.(option.id);
              onSelect(option.id);
            }}
            variant="unstyled"
          >
            <span className="block text-sm font-black uppercase tracking-[0.08em] text-[var(--homepage-panel-text-strong)]">
              {option.label}
            </span>
            {isOwned ? null : (
              <span className="mt-1 flex items-center gap-1 text-xs font-bold text-[var(--homepage-record-label)]">
                <Lock className="h-3 w-3" strokeWidth={2.6} />
                {option.priceCoins} moedas
              </span>
            )}
            {isSelected ? (
              <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--homepage-highlight-border)] bg-white text-[var(--rounds-highlight-text)]">
                <Check className="h-4 w-4" strokeWidth={3} />
              </span>
            ) : null}
          </Button>
        );
      })}
    </div>
  );
}

function ColorRow({
  label,
  colors,
  selected,
  hint,
  isDisabled = false,
  onSelect,
}: Readonly<{ label: string; colors: string[]; selected: string; hint?: string; isDisabled?: boolean; onSelect: (color: string) => void }>) {
  return (
    <div className="space-y-2 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white/80 p-4">
      <p className="text-sm font-black uppercase tracking-[0.12em] text-[var(--homepage-record-label)]">{label}</p>
      <div className={cn("flex flex-wrap gap-2", isDisabled && "opacity-50 grayscale")}>
        {colors.map((color) => (
          <Button
            aria-label={`${label} ${color}`}
            aria-pressed={color === selected && !isDisabled}
            className={cn(
              "h-9 w-9 rounded-full border",
              color === selected && !isDisabled ? "border-[var(--rounds-highlight-text)] ring-2 ring-[rgba(132,212,0,0.34)]" : "border-black/20",
            )}
            disabled={isDisabled}
            key={color}
            onClick={() => onSelect(color)}
            style={{ backgroundColor: color }}
            variant="unstyled"
          >
            <span className="sr-only">{color}</span>
          </Button>
        ))}
      </div>
      {hint ? <p className="text-sm font-semibold text-[var(--homepage-panel-text-strong)]">{hint}</p> : null}
    </div>
  );
}

function SectionTitle({ children }: Readonly<{ children: string }>) {
  return <p className="text-xs font-black uppercase tracking-[0.12em] text-[var(--homepage-record-label)]">{children}</p>;
}

function ShirtNumberField({ shirtNumber, onChange }: Readonly<{ shirtNumber: number; onChange: (shirtNumber: number) => void }>) {
  // The text may be empty while typing; the avatar keeps the last valid number.
  const [typedText, setTypedText] = useState(String(shirtNumber));

  function choose(nextNumber: number) {
    const validNumber = Math.min(MAX_SHIRT_NUMBER, Math.max(0, nextNumber));
    setTypedText(String(validNumber));
    onChange(validNumber);
  }

  function handleTyping(text: string) {
    const digits = text.replace(/\D/g, "").slice(0, 2);
    setTypedText(digits);
    if (digits !== "") onChange(Number(digits));
  }

  const stepButtonClassName =
    "flex h-11 w-11 items-center justify-center rounded-[12px] border border-[var(--homepage-panel-divider)] bg-white text-[var(--homepage-panel-text-strong)] hover:border-[var(--homepage-highlight-border)]";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white/80 p-4">
      <label className="text-sm font-black uppercase tracking-[0.12em] text-[var(--homepage-record-label)]" htmlFor="avatar-shirt-number">
        Número da camisa
      </label>
      <div className="flex items-center gap-2">
        <Button aria-label="Diminuir número" className={stepButtonClassName} onClick={() => choose(shirtNumber - 1)} variant="unstyled">
          <Minus className="h-4 w-4" strokeWidth={3} />
        </Button>
        <Input
          autoComplete="off"
          className="h-11 w-16 rounded-[12px] border border-[var(--homepage-panel-divider)] bg-white text-center text-xl font-black text-[var(--homepage-panel-text-strong)] outline-none focus:border-[var(--homepage-highlight-border)]"
          id="avatar-shirt-number"
          inputMode="numeric"
          onBlur={() => setTypedText(String(shirtNumber))}
          onChange={(event) => handleTyping(event.target.value)}
          value={typedText}
        />
        <Button aria-label="Aumentar número" className={stepButtonClassName} onClick={() => choose(shirtNumber + 1)} variant="unstyled">
          <Plus className="h-4 w-4" strokeWidth={3} />
        </Button>
      </div>
    </div>
  );
}

export function Avatar3dEditor({
  clubKit,
  isCaptain,
  currentConfig,
  ownedOptionIds,
  onBuyOption,
  onClose,
  onDraftChange,
  onEquipped,
  onSave,
  open,
  restoredDraft,
  showsSavedAvatars,
}: Readonly<Avatar3dEditorProps>) {
  const [draftConfig, setDraftConfig] = useState(restoredDraft ?? currentConfig);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailure, setSaveFailure] = useState<ActionFeedback | null>(null);
  const [selectedTab, setSelectedTab] = useState<EditorTab>("body");
  const [previewAnimation, setPreviewAnimation] = useState<Avatar3dAnimation>("idle");
  const editorId = useId();
  const panelId = `${editorId}-panel`;
  const getTabId = (tab: EditorTab) => `${editorId}-tab-${tab}`;
  const tabs = showsSavedAvatars ? [...EDITOR_TABS, SAVED_AVATARS_TAB] : EDITOR_TABS;

  function update(change: Partial<Avatar3dConfig>) {
    const nextConfig = { ...draftConfig, ...change };
    setDraftConfig(nextConfig);
    onDraftChange(nextConfig);
  }

  // The dice never change the shirt number; the kit and the armband are not the player's to choose.
  function handleRandomize() {
    const ownedSet = new Set(ownedOptionIds);
    const pickOwned = <TId extends string>(options: Array<Avatar3dOption<TId>>) =>
      pickRandom(options.filter((option) => isAvatar3dOptionOwned(option, ownedSet))).id;
    update({
      build: pickOwned(AVATAR_3D_BUILD_OPTIONS),
      dominantFoot: pickOwned(AVATAR_3D_FOOT_OPTIONS),
      skinColor: pickRandom(AVATAR_3D_SKIN_TONES),
      hairColor: pickRandom(AVATAR_3D_HAIR_COLORS),
      beardColor: pickRandom(AVATAR_3D_BEARD_COLORS),
      eyeColor: pickRandom(AVATAR_3D_EYE_COLORS),
      hairId: pickOwned(AVATAR_3D_HAIR_OPTIONS),
      eyesId: pickOwned(AVATAR_3D_EYE_OPTIONS),
      eyebrowId: pickOwned(AVATAR_3D_EYEBROW_OPTIONS),
      noseId: pickOwned(AVATAR_3D_NOSE_OPTIONS),
      earsId: pickOwned(AVATAR_3D_EAR_OPTIONS),
      cheeksId: pickOwned(AVATAR_3D_CHEEK_OPTIONS),
      mouthId: pickOwned(AVATAR_3D_MOUTH_OPTIONS),
      beardId: pickOwned(AVATAR_3D_BEARD_OPTIONS),
      shirtId: pickOwned(AVATAR_3D_SHIRT_OPTIONS),
      sockLengthId: pickOwned(AVATAR_3D_SOCK_OPTIONS),
      bootId: pickOwned(AVATAR_3D_BOOT_OPTIONS),
      bootColor: pickRandom(AVATAR_3D_BOOT_COLORS),
      bootAccentColor: pickRandom(AVATAR_3D_BOOT_ACCENT_COLORS),
      guardColor: pickRandom(AVATAR_3D_GUARD_COLORS),
    });
  }

  // Only the selected tab is reached with Tab; the arrows, Home and End go to the others.
  function handleTabListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const selectedIndex = tabs.findIndex((tab) => tab.id === selectedTab);
    const nextIndexes: Record<string, number> = {
      ArrowRight: (selectedIndex + 1) % tabs.length,
      ArrowLeft: (selectedIndex - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const nextIndex = nextIndexes[event.key];
    if (nextIndex === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    setSelectedTab(tabs[nextIndex].id);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[nextIndex]?.focus();
  }

  async function handleSave() {
    setSaveFailure(null);
    setIsSaving(true);
    const failure = await onSave(draftConfig);
    setIsSaving(false);

    if (failure) {
      setSaveFailure(failure);
    } else {
      onClose();
    }
  }

  // Closed while it saves, the editor could not tell that the changes were not saved.
  function handleClose() {
    if (!isSaving) onClose();
  }

  return (
    <Modal className="w-full overflow-hidden rounded-[22px]" onClose={handleClose} open={open} title="Editar jogador">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(250px,360px)_1fr]">
        <div className="space-y-4">
          <Avatar3dZoomPreview animation={previewAnimation} clubKit={clubKit} config={draftConfig} isCaptain={isCaptain} />
          <div className="flex flex-wrap gap-2">
            {PREVIEW_ANIMATIONS.map((animation) => (
              <Button
                aria-pressed={previewAnimation === animation.id}
                className={cn(
                  "rounded-[12px] border px-3 py-1.5 text-xs font-black uppercase tracking-[0.08em]",
                  previewAnimation === animation.id
                    ? "border-[var(--homepage-highlight-border)] bg-white text-[var(--rounds-highlight-text)]"
                    : "border-[var(--homepage-panel-divider)] bg-white/80 text-[var(--homepage-panel-text-strong)]",
                )}
                key={animation.id}
                onClick={() => setPreviewAnimation(animation.id)}
                variant="unstyled"
              >
                {animation.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap" disabled={isSaving} onClick={handleSave} radius="xl" size="md" variant="primary">
              <Check className="h-4 w-4" strokeWidth={2.6} />
              {isSaving ? "Salvando..." : "Salvar"}
            </Button>
            <Button className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap" disabled={isSaving} onClick={handleRandomize} radius="xl" size="md" variant="secondary">
              <Dices className="h-4 w-4" strokeWidth={2.6} />
              Aleatório
            </Button>
          </div>
          {saveFailure ? <ActionFeedbackBox feedback={saveFailure} /> : null}
          {restoredDraft && !saveFailure ? <InfoBox>Recuperamos as mudanças que você não tinha salvado.</InfoBox> : null}
        </div>

        {/* A change made while it saves would be lost. */}
        <div className="min-w-0 space-y-4" inert={isSaving}>
          <div aria-label="Partes do jogador" className="flex gap-2 overflow-x-auto pb-1 lg:flex-wrap" onKeyDown={handleTabListKeyDown} role="tablist">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = selectedTab === tab.id;
              return (
                <Button
                  aria-controls={panelId}
                  aria-selected={isSelected}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-[14px] border px-3 py-2 text-sm font-black uppercase tracking-[0.08em]",
                    isSelected
                      ? "border-[var(--homepage-highlight-border)] bg-white text-[var(--rounds-highlight-text)]"
                      : "border-[var(--homepage-panel-divider)] bg-white/80 text-[var(--homepage-panel-text-strong)] hover:bg-white",
                  )}
                  id={getTabId(tab.id)}
                  key={tab.id}
                  onClick={() => setSelectedTab(tab.id)}
                  role="tab"
                  tabIndex={isSelected ? 0 : -1}
                  variant="unstyled"
                >
                  <Icon className="h-4 w-4" strokeWidth={2.6} />
                  {tab.label}
                </Button>
              );
            })}
          </div>

          <div aria-labelledby={getTabId(selectedTab)} id={panelId} role="tabpanel">
            {selectedTab === "body" ? (
              <div className="space-y-4">
                <OptionGrid onBuy={onBuyOption} onSelect={(build) => update({ build })} options={AVATAR_3D_BUILD_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.build} />
                <ColorRow colors={AVATAR_3D_SKIN_TONES} label="Tom de pele" onSelect={(skinColor) => update({ skinColor })} selected={draftConfig.skinColor} />
                <SectionTitle>Pé dominante</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(dominantFoot) => update({ dominantFoot })} options={AVATAR_3D_FOOT_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.dominantFoot} />
              </div>
            ) : null}

            {selectedTab === "hair" ? (
              <div className="space-y-4">
                <OptionGrid onBuy={onBuyOption} onSelect={(hairId) => update({ hairId })} options={AVATAR_3D_HAIR_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.hairId} />
                <ColorRow
                  colors={AVATAR_3D_HAIR_COLORS}
                  hint={draftConfig.hairId === "hair_bald" ? "Careca não usa cor de cabelo. Para mudar a cor, escolha outro corte." : undefined}
                  isDisabled={draftConfig.hairId === "hair_bald"}
                  label="Cor do cabelo"
                  onSelect={(hairColor) => update({ hairColor })}
                  selected={draftConfig.hairColor}
                />
              </div>
            ) : null}

            {selectedTab === "face" ? (
              <div className="space-y-4">
                <SectionTitle>Bochechas</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(cheeksId) => update({ cheeksId })} options={AVATAR_3D_CHEEK_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.cheeksId} />
                <SectionTitle>Olhos</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(eyesId) => update({ eyesId })} options={AVATAR_3D_EYE_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.eyesId} />
                <ColorRow colors={AVATAR_3D_EYE_COLORS} label="Cor dos olhos" onSelect={(eyeColor) => update({ eyeColor })} selected={draftConfig.eyeColor} />
                <SectionTitle>Sobrancelhas</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(eyebrowId) => update({ eyebrowId })} options={AVATAR_3D_EYEBROW_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.eyebrowId} />
                <SectionTitle>Nariz</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(noseId) => update({ noseId })} options={AVATAR_3D_NOSE_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.noseId} />
                <SectionTitle>Orelhas</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(earsId) => update({ earsId })} options={AVATAR_3D_EAR_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.earsId} />
                <SectionTitle>Boca</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(mouthId) => update({ mouthId })} options={AVATAR_3D_MOUTH_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.mouthId} />
              </div>
            ) : null}

            {selectedTab === "beard" ? (
              <div className="space-y-4">
                <OptionGrid onBuy={onBuyOption} onSelect={(beardId) => update({ beardId })} options={AVATAR_3D_BEARD_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.beardId} />
                <ColorRow colors={AVATAR_3D_BEARD_COLORS} label="Cor da barba e sobrancelhas" onSelect={(beardColor) => update({ beardColor })} selected={draftConfig.beardColor} />
              </div>
            ) : null}

            {selectedTab === "kit" ? (
              <div className="space-y-4">
                <ShirtNumberField onChange={(shirtNumber) => update({ shirtNumber })} shirtNumber={draftConfig.shirtNumber} />
                <SectionTitle>Camisa</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(shirtId) => update({ shirtId })} options={AVATAR_3D_SHIRT_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.shirtId} />
                <SectionTitle>Meiões</SectionTitle>
                <OptionGrid onBuy={onBuyOption} onSelect={(sockLengthId) => update({ sockLengthId })} options={AVATAR_3D_SOCK_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.sockLengthId} />
                <p className="text-sm font-semibold text-[var(--homepage-panel-text-strong)]">As cores do uniforme seguem o seu clube.</p>
              </div>
            ) : null}

            {selectedTab === "boots" ? (
              <div className="space-y-4">
                <OptionGrid onBuy={onBuyOption} onSelect={(bootId) => update({ bootId })} options={AVATAR_3D_BOOT_OPTIONS} ownedOptionIds={ownedOptionIds} selectedId={draftConfig.bootId} />
                <ColorRow colors={AVATAR_3D_BOOT_COLORS} label="Cor da chuteira" onSelect={(bootColor) => update({ bootColor })} selected={draftConfig.bootColor} />
                <ColorRow colors={AVATAR_3D_BOOT_ACCENT_COLORS} label="Detalhes" onSelect={(bootAccentColor) => update({ bootAccentColor })} selected={draftConfig.bootAccentColor} />
                <ColorRow
                  colors={AVATAR_3D_GUARD_COLORS}
                  hint={draftConfig.sockLengthId === "ankle" ? undefined : "O meião está cobrindo a caneleira. Para ela aparecer, escolha o meião “Curta” na aba Uniforme."}
                  label="Caneleira"
                  onSelect={(guardColor) => update({ guardColor })}
                  selected={draftConfig.guardColor}
                />
              </div>
            ) : null}

            {selectedTab === "saved" ? (
              <Avatar3dSavedAvatars
                draftConfig={draftConfig}
                equippedConfig={currentConfig}
                onEquipped={(equippedConfig) => {
                  setDraftConfig(equippedConfig);
                  onEquipped();
                }}
              />
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
}

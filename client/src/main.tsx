import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import type { ChatMessage, ConnectorHealth, Platform, ServerSnapshot, Source, ViewerSummary } from "@aggregator/shared";
import "./styles.css";

const socket = io(import.meta.env.VITE_SERVER_URL || window.location.origin);
const overlayParams = new URLSearchParams(window.location.search);
const isOverlayMode = overlayParams.get("overlay") === "1";
type OverlayTheme = "dark" | "light";
const overlayThemes: OverlayTheme[] = ["dark", "light"];
const fixedOverlayLimitParam = Number(overlayParams.get("limit"));
const fixedOverlayLimit = Number.isFinite(fixedOverlayLimitParam) && fixedOverlayLimitParam > 0 ? Math.min(80, Math.floor(fixedOverlayLimitParam)) : null;
const showOverlayControls = overlayParams.get("controls") === "1";
const overlayScaleParam = Number(overlayParams.get("scale"));
const initialOverlayScale = Number.isFinite(overlayScaleParam) && overlayScaleParam > 0 ? Math.min(2, Math.max(0.6, overlayScaleParam)) : 1;
const platforms: Platform[] = ["twitch", "kick", "x"];
const OVERLAY_STATE_KEY = "market-bubble-overlay-state";
// Must match the CSS gap on .overlayFeed.
const OVERLAY_FEED_GAP = 16;

type SharedOverlayState = {
  paused: boolean;
  platformFilter: Platform | "all";
  sourceFilter: string;
};

function readSharedOverlayState(): SharedOverlayState | null {
  try {
    const value = window.localStorage.getItem(OVERLAY_STATE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<SharedOverlayState>;
    const platformFilter = parsed.platformFilter;
    if (platformFilter && platformFilter !== "all" && !platforms.includes(platformFilter as Platform)) return null;
    return {
      paused: parsed.paused === true,
      platformFilter: platformFilter ?? "all",
      sourceFilter: typeof parsed.sourceFilter === "string" ? parsed.sourceFilter : "all"
    };
  } catch {
    return null;
  }
}

const initialSharedOverlayState = isOverlayMode ? readSharedOverlayState() : null;

if (isOverlayMode) {
  document.documentElement.style.background = "transparent";
  document.body.style.background = "transparent";
}

function getInitialOverlayTheme(): OverlayTheme {
  const requestedTheme = overlayParams.get("theme");
  return overlayThemes.includes(requestedTheme as OverlayTheme) ? (requestedTheme as OverlayTheme) : "dark";
}

function formatCount(value: number | null | undefined) {
  if (typeof value !== "number") return "—";
  if (value >= 1000) return `${Math.round(value / 1000)}K`;
  return String(value);
}

function sourceAudienceValue(source?: Source) {
  return source?.audience?.value ?? source?.viewerCount ?? null;
}

function sourceAudienceLabel(source?: Source) {
  return source?.audience?.label ?? "viewers";
}

function platformLabel(platform: Platform) {
  return platform === "x" ? "X" : platform.toUpperCase();
}

type OverlayViewerStats = {
  label: string;
  totalKnown: number;
  byPlatform: { platform: Platform; label: "reach" | "viewers"; total: number; hasMetric: boolean }[];
};

function OverlayMessage({ message, source, measure = false }: { message: ChatMessage; source?: Source; measure?: boolean }) {
  const isCreator = source ? message.author.toLowerCase() === source.handle.toLowerCase() : false;
  return (
    <article className={`message platform-${message.platform} ${isCreator ? "fromCreator" : ""} ${measure ? "measureMessage" : ""}`}>
      <div className="messageMeta">
        <span className="badge">{platformLabel(message.platform)}</span>
        {isCreator ? (
          <strong className="creatorName">@{message.author}</strong>
        ) : (
          <>
            <strong>@{message.author}</strong>
            <span className="chatContext">{message.platform === "x" ? "replying to" : "in"} {source?.displayName ?? message.sourceId}</span>
          </>
        )}
        <span>{new Date(message.timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>
        {message.isReplay ? <span className="replayBadge">REPLAY</span> : null}
      </div>
      <p>{message.body}</p>
    </article>
  );
}

function Overlay({
  messages,
  sources,
  overlayTheme,
  setOverlayTheme,
  viewerStats,
  paused
}: {
  messages: ChatMessage[];
  sources: Source[];
  overlayTheme: OverlayTheme;
  setOverlayTheme: (theme: OverlayTheme) => void;
  viewerStats: OverlayViewerStats;
  paused: boolean;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [feedHeight, setFeedHeight] = useState(0);
  const [messageHeights, setMessageHeights] = useState<Record<string, number>>({});
  const [overlayScale, setOverlayScale] = useState(initialOverlayScale);
  const sourceById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);
  const messagePool = useMemo(() => messages.slice(0, fixedOverlayLimit ?? 80).reverse(), [messages]);

  useLayoutEffect(() => {
    const updateHeight = () => setFeedHeight(feedRef.current?.clientHeight ?? 0);
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    if (feedRef.current) observer.observe(feedRef.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const container = measureRef.current;
    if (!container) return;
    const next: Record<string, number> = {};
    for (const element of Array.from(container.children)) {
      const id = element.getAttribute("data-message-id");
      if (id) next[id] = (element as HTMLElement).offsetHeight;
    }
    setMessageHeights(next);
  }, [messagePool, overlayScale]);

  const changeOverlayScale = (nextScale: number) => {
    const scale = Math.min(2, Math.max(0.6, Math.round(nextScale * 10) / 10));
    setOverlayScale(scale);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("scale", String(scale));
    window.history.replaceState(null, "", nextUrl.toString());
  };

  const lastTopMessageId = useRef<string | null>(null);

  const fittedMessages = useMemo(() => {
    if (fixedOverlayLimit) return messages.slice(0, fixedOverlayLimit);
    if (!feedHeight) return messages.slice(0, 6);
    const selected: ChatMessage[] = [];
    let used = 0;
    const gap = OVERLAY_FEED_GAP;
    for (const message of messages) {
      const height = messageHeights[message.id];
      if (!height) continue;
      const nextUsed = used + height + (selected.length ? gap : 0);
      if (nextUsed > feedHeight) break;
      selected.push(message);
      used = nextUsed;
    }
    return selected;
  }, [feedHeight, messageHeights, messages]);

  // Slide the feed down by the incoming message's height so new entries
  // scroll in instead of snapping the whole list (reads as flicker on stream).
  useLayoutEffect(() => {
    const feedElement = feedRef.current;
    const topMessage = fittedMessages[0];
    if (!feedElement || !topMessage) return;
    const previousTopId = lastTopMessageId.current;
    lastTopMessageId.current = topMessage.id;
    const height = messageHeights[topMessage.id];
    if (!previousTopId || previousTopId === topMessage.id || !height) return;
    feedElement.style.transition = "none";
    feedElement.style.transform = `translateY(-${height + OVERLAY_FEED_GAP}px)`;
    requestAnimationFrame(() => {
      feedElement.style.transition = "transform 420ms cubic-bezier(0.22, 0.9, 0.32, 1)";
      feedElement.style.transform = "translateY(0)";
    });
  }, [fittedMessages, messageHeights]);

  return (
    <main className={`app overlayMode overlay-${overlayTheme}`} style={{ "--overlayScale": overlayScale } as React.CSSProperties}>
      <section className="workspace">
        <section className="contentGrid" ref={frameRef}>
          <div className={`overlayControls ${showOverlayControls ? "overlayControlsPinned" : ""}`} aria-label="Overlay theme">
            {overlayThemes.map((theme) => (
              <button
                key={theme}
                className={overlayTheme === theme ? "active" : ""}
                onClick={(event) => {
                  event.currentTarget.blur();
                  setOverlayTheme(theme);
                  const nextUrl = new URL(window.location.href);
                  nextUrl.searchParams.set("theme", theme);
                  window.history.replaceState(null, "", nextUrl.toString());
                }}
              >
                {theme}
              </button>
            ))}
            <span className="overlayControlDivider" />
            <button onClick={(event) => { event.currentTarget.blur(); changeOverlayScale(overlayScale - 0.1); }} aria-label="Decrease overlay scale">−</button>
            <button className="overlayScaleValue" onClick={(event) => { event.currentTarget.blur(); changeOverlayScale(1); }} title="Reset overlay scale">
              {Math.round(overlayScale * 100)}%
            </button>
            <button onClick={(event) => { event.currentTarget.blur(); changeOverlayScale(overlayScale + 0.1); }} aria-label="Increase overlay scale">+</button>
          </div>

          <div className="overlayViewerBar">
            <div>
              <small>{viewerStats.label} {paused ? <span className="overlayPaused">Paused</span> : null}</small>
              <strong>{formatCount(viewerStats.totalKnown)}</strong>
            </div>
            <div className="overlayViewerChips">
              {viewerStats.byPlatform.filter((item) => item.hasMetric).map((item) => (
                <span key={item.platform} className={`overlayViewerChip platform-${item.platform}`}>
                  {platformLabel(item.platform)} {item.label} {formatCount(item.total)}
                </span>
              ))}
            </div>
          </div>

          <div className="overlayFeed" ref={feedRef}>
            {fittedMessages.map((message) => (
              <OverlayMessage key={message.id} message={message} source={sourceById.get(message.sourceId)} />
            ))}
            <div className="overlayMeasure" ref={measureRef} aria-hidden="true">
              {messagePool.map((message) => (
                <div key={message.id} data-message-id={message.id}>
                  <OverlayMessage message={message} source={sourceById.get(message.sourceId)} measure />
                </div>
              ))}
            </div>
          </div>
        </section>
      </section>
    </main>
  );
}

function App() {
  const [sources, setSources] = useState<Source[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [health, setHealth] = useState<ConnectorHealth[]>([]);
  const [viewers, setViewers] = useState<ViewerSummary>({ totalKnown: 0, byPlatform: { twitch: 0, kick: 0, x: 0 }, updatedAt: new Date().toISOString() });
  const [paused, setPaused] = useState(initialSharedOverlayState?.paused ?? false);
  const [buffered, setBuffered] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState<Platform | "all">(initialSharedOverlayState?.platformFilter ?? (overlayParams.get("platform") as Platform | null) ?? "all");
  const [sourceFilter, setSourceFilter] = useState(initialSharedOverlayState?.sourceFilter ?? overlayParams.get("source") ?? "all");
  const [dark, setDark] = useState(true);
  const [overlayTheme, setOverlayTheme] = useState<OverlayTheme>(getInitialOverlayTheme);
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    document.documentElement.classList.toggle("transparentRoot", isOverlayMode);
    document.body.classList.toggle("transparentRoot", isOverlayMode);
  }, []);

  useEffect(() => {
    if (isOverlayMode) return;
    const state: SharedOverlayState = { paused, platformFilter, sourceFilter };
    window.localStorage.setItem(OVERLAY_STATE_KEY, JSON.stringify(state));
  }, [paused, platformFilter, sourceFilter]);

  useEffect(() => {
    if (!isOverlayMode) return;
    const applyState = (state: SharedOverlayState) => {
      setPlatformFilter(state.platformFilter);
      setSourceFilter(state.sourceFilter);
      const nextUrl = new URL(window.location.href);
      if (state.platformFilter === "all") nextUrl.searchParams.delete("platform");
      else nextUrl.searchParams.set("platform", state.platformFilter);
      if (state.sourceFilter === "all") nextUrl.searchParams.delete("source");
      else nextUrl.searchParams.set("source", state.sourceFilter);
      window.history.replaceState(null, "", nextUrl.toString());
      setPaused((wasPaused) => {
        if (wasPaused && !state.paused) {
          setBuffered((pending) => {
            setMessages((current) => [...pending, ...current].slice(0, 250));
            return [];
          });
        }
        return state.paused;
      });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== OVERLAY_STATE_KEY || !event.newValue) return;
      try {
        applyState(JSON.parse(event.newValue) as SharedOverlayState);
      } catch {
        // Ignore malformed state written by older builds.
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onConnectError = () => setConnected(false);
    const onSnapshot = (snapshot: ServerSnapshot) => {
      setConnected(true);
      setSources(snapshot.sources);
      setMessages(snapshot.messages);
      setHealth(snapshot.health);
      setViewers(snapshot.viewers);
    };
    const onMessage = (message: ChatMessage) => {
      if (paused) setBuffered((current) => [message, ...current].slice(0, 50));
      else setMessages((current) => [message, ...current].slice(0, 250));
    };
    const onSource = (source: Source) => setSources((current) => current.map((item) => (item.id === source.id ? source : item)));
    const onViewer = (summary: ViewerSummary) => setViewers(summary);
    const onHealth = (item: ConnectorHealth) => setHealth((current) => current.map((existing) => (existing.id === item.id ? item : existing)));

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("snapshot", onSnapshot);
    socket.on("message:new", onMessage);
    socket.on("source:update", onSource);
    socket.on("viewer:update", onViewer);
    socket.on("connector:update", onHealth);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("snapshot", onSnapshot);
      socket.off("message:new", onMessage);
      socket.off("source:update", onSource);
      socket.off("viewer:update", onViewer);
      socket.off("connector:update", onHealth);
    };
  }, [paused]);

  const visibleMessages = useMemo(() => {
    return messages.filter((message) => {
      const source = sources.find((item) => item.id === message.sourceId);
      const haystack = `${message.author} ${message.body} ${source?.displayName ?? ""}`.toLowerCase();
      return (
        (platformFilter === "all" || message.platform === platformFilter) &&
        (sourceFilter === "all" || message.sourceId === sourceFilter) &&
        (!query || haystack.includes(query.toLowerCase()))
      );
    });
  }, [messages, platformFilter, query, sourceFilter, sources]);

  const overlayViewerStats = useMemo(() => {
    const scopedSources = sources.filter((source) => source.enabled && (platformFilter === "all" || source.platform === platformFilter) && (sourceFilter === "all" || source.id === sourceFilter));
    const liveViewerTotal = scopedSources.reduce((total, source) => source.audience?.kind === "cumulative" ? total : total + (source.viewerCount ?? 0), 0);
    const selectedSource = sources.find((source) => source.id === sourceFilter);
    const label = selectedSource ? `${selectedSource.displayName} ${sourceAudienceLabel(selectedSource)}` : platformFilter !== "all" ? `${platformFilter} ${platformFilter === "x" ? "reach" : "viewers"}` : "Live viewers";
    return {
      label,
      totalKnown: selectedSource?.audience?.kind === "cumulative" ? (selectedSource.audience.value ?? 0) : liveViewerTotal,
      byPlatform: platforms.map((platform) => ({
        platform,
        label: (platform === "x" ? "reach" : "viewers") as "reach" | "viewers",
        hasMetric: scopedSources.some((source) => source.platform === platform && typeof sourceAudienceValue(source) === "number"),
        total: scopedSources.filter((source) => source.platform === platform).reduce((total, source) => total + (sourceAudienceValue(source) ?? 0), 0)
      }))
    };
  }, [platformFilter, sourceFilter, sources]);

  const flushBuffer = () => {
    setMessages((current) => [...buffered, ...current].slice(0, 250));
    setBuffered([]);
    setPaused(false);
  };

  const openOverlay = () => {
    const overlayUrl = new URL(window.location.href);
    overlayUrl.searchParams.set("overlay", "1");
    if (platformFilter === "all") overlayUrl.searchParams.delete("platform");
    else overlayUrl.searchParams.set("platform", platformFilter);
    if (sourceFilter === "all") overlayUrl.searchParams.delete("source");
    else overlayUrl.searchParams.set("source", sourceFilter);
    overlayUrl.searchParams.set("theme", overlayTheme);
    window.open(overlayUrl.toString(), "chat-overlay", "width=440,height=900,menubar=no,toolbar=no,location=no,status=no");
  };

  if (isOverlayMode) {
    return <Overlay messages={visibleMessages} sources={sources} overlayTheme={overlayTheme} setOverlayTheme={setOverlayTheme} viewerStats={overlayViewerStats} paused={paused} />;
  }

  return (
    <main className={`${dark ? "app dark" : "app light"}`}>
      <aside className="rail">
        <div className="brand">
          <span className="brandMark">MB</span>
          <div>
            <strong>Market Bubble</strong>
            <small>LIVE / THURSDAYS / 1PM PST</small>
          </div>
        </div>
        <div className="sourceList">
          {sources.map((source) => (
            <button key={source.id} className={`source source-${source.platform} ${sourceFilter === source.id ? "selected" : ""}`} onClick={() => setSourceFilter(sourceFilter === source.id ? "all" : source.id)}>
              <span>
                <strong>{source.displayName}</strong>
                <small>{source.platform} / @{source.handle}</small>
              </span>
              <span className={`status ${source.status}`}>{source.status}</span>
              <span className="count">
                {formatCount(sourceAudienceValue(source))}
                <small>{sourceAudienceLabel(source)}</small>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <h1>Market Bubble live tape</h1>
            <p>Prediction-market discourse from Twitch, Kick, and X in one feed.</p>
          </div>
          <div className="actions">
            <button onClick={openOverlay} title="Open transparent stream overlay">Popout</button>
            <button onClick={() => setDark((value) => !value)} title="Toggle theme">{dark ? "Light" : "Dark"}</button>
            {paused ? <button className="primary" onClick={flushBuffer}>Resume ({buffered.length})</button> : <button onClick={() => setPaused(true)}>Pause</button>}
          </div>
        </header>

        {!connected ? <div className="connectionNotice">Backend offline. Start or refresh the local server to restore the replay feed.</div> : null}

        <section className="viewerStrip">
          <div className="metric total">
            <small>Live viewers</small>
            <strong>{formatCount(viewers.totalKnown)}</strong>
          </div>
          {platforms.map((platform) => (
            <button key={platform} className={`metric platform-${platform} ${platformFilter === platform ? "active" : ""}`} onClick={() => setPlatformFilter(platformFilter === platform ? "all" : platform)}>
              <small>{platform === "x" ? "x reach" : platform}</small>
              <strong>
                {platform === "x"
                  ? formatCount(sources.filter((source) => source.enabled && source.platform === "x").reduce((total, source) => total + (source.audience?.value ?? 0), 0))
                  : sources.some((source) => source.platform === platform && typeof source.viewerCount === "number")
                    ? formatCount(viewers.byPlatform[platform])
                    : "—"}
              </strong>
            </button>
          ))}
        </section>

        <section className="controls">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search author, message, or creator" />
          <select value={platformFilter} onChange={(event) => setPlatformFilter(event.target.value as Platform | "all")}>
            <option value="all">All platforms</option>
            {platforms.map((platform) => <option key={platform} value={platform}>{platform}</option>)}
          </select>
          <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}>
            <option value="all">All sources</option>
            {sources.map((source) => <option key={source.id} value={source.id}>{source.displayName} / {source.platform}</option>)}
          </select>
        </section>

        <section className="contentGrid">
          <div className="feed">
            {visibleMessages.length === 0 ? <div className="empty">No messages match the current filters.</div> : visibleMessages.map((message) => <OverlayMessage key={message.id} message={message} source={sources.find((source) => source.id === message.sourceId)} />)}
          </div>
          <aside className="healthPanel">
            <h2>Connector health</h2>
            {health.map((item) => (
              <div key={item.id} className={`health status-${item.status}`}>
                <span className={`dot ${item.platform}`} />
                <div>
                  <strong>{item.label}</strong>
                  <small>{item.mode} / {item.status}</small>
                  <p>{item.detail}</p>
                </div>
              </div>
            ))}
          </aside>
        </section>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

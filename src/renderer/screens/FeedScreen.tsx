/**
 * The Feed (docs/THE-FEED.md) — the league's social layer.
 *
 * Playtest F5: this used to be a single filtered column of paragraphs, which
 * reads as a second inbox no matter how good the prose is. What makes a
 * timeline a timeline is not the posts — it's the *accounts*: faces down the
 * left edge, a verified badge that tells you at a glance whether you're
 * reading a player, a beat writer or a club's comms department, a follow
 * button on every one of them, and a rail that suggests who else to follow.
 *
 * So the surface is now built around the author, not the post:
 *   · four timelines — For you / Following / Media / Wire
 *   · every account followable (engine: Career.toggleFollowAuthor), not just
 *     the four pundits that happened to be in the top strip
 *   · a Following view that is genuinely YOUR feed
 *   · click any account to open its profile timeline (bio, followers, posts)
 *   · Who to follow + Trending rails built from real league activity
 *
 * Posts still come from the salience engine — only what genuinely deviates
 * from the recorded expectations gets published. Nothing here invents facts.
 */
import { NumbersStory } from '../components/numbers/NumbersChart'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FeedView, FeedAuthor } from '../../worker/protocol'
import { authorFollowers } from '@engine/story/salience'
import { dayToDateISO } from '../../engine/career/views'
import { TeamCrest } from '../components/Crest'
import { Linkify } from '../components/Linkify'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { fmtDate } from '../components/format'
import { useNav } from '../components/NavContext'
import { ScreenHeader, ScreenStateNotices } from '../components/ui'
import { BeatReader } from '../components/BeatReader'
import { useClient, useScreenData } from '../hooks/useSim'
import { t } from '../i18n'
import { InlineClip, InlineFeedProvider, useInlineFeed } from '../components/playback/InlineClips'

const FEED_PAGE = 40

type Tab = 'foryou' | 'following' | 'media' | 'wire' | 'beat' | 'saved'

const TABS: Array<{ id: Tab; label: string; hint: string }> = [
  { id: 'foryou', label: 'For you', hint: 'Everything the league is talking about' },
  { id: 'following', label: 'Following', hint: 'Only the accounts you follow' },
  { id: 'media', label: 'Media', hint: 'Reporters, columnists and models' },
  { id: 'wire', label: 'Wire', hint: 'The GM terminal — official and back-channel' },
  { id: 'beat', label: 'The Beat', hint: 'Your club’s daily beat outlet: notebooks, grades, the mailbag' },
  { id: 'saved', label: 'Saved', hint: 'Posts you saved, kept with your career' },
]

/** What each account IS, and the colour its verified badge is drawn in. The
 *  badge colour is the whole point of the vocabulary: you should be able to
 *  tell a player from a journalist from a club without reading a word. */
const KIND_META: Record<string, { label: string; color: string }> = {
  player:  { label: 'Player',       color: 'var(--cyan)' },
  club:    { label: 'Club',         color: 'var(--green)' },
  beat:    { label: 'Beat',         color: 'var(--red)' },
  gm:      { label: 'Front Office', color: 'var(--orange)' },
  insider: { label: 'Insider',      color: 'var(--pink)' },
  analyst: { label: 'Journalist',   color: 'var(--amber)' },
  stats:   { label: 'Analytics',    color: 'var(--violet-h)' },
  wire:    { label: 'League',       color: 'var(--muted)' },
}

function kindMeta(kind: string): { label: string; color: string } {
  return KIND_META[kind] ?? { label: kind, color: 'var(--muted)' }
}

/** A club's three-letter abbreviation, read off its official account's outlet
 *  ("Official · GRB"). The crest tile falls back to this text when no logo
 *  pack is installed, and an unlabelled tile is just a coloured square. */
function clubAbbr(feed: FeedView, teamId: string | undefined): string {
  if (!teamId) return ''
  return feed.authors[`club:${teamId}`]?.outlet?.split('· ')[1] ?? ''
}

const LS_LIKES = 'hockeyFeedLikes'

function readLikes(): Set<string> {
  try {
    const raw = localStorage.getItem(LS_LIKES)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

function fmtCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

/** Social-media time: recent posts read in days, older ones as a date. */
function stamp(post: { day: number; year: number; dateISO?: string }, today: number, thisYear: number): string {
  if (post.year === thisYear) {
    const ago = today - post.day
    if (ago <= 0) return 'now'
    if (ago === 1) return '1d'
    if (ago < 7) return `${ago}d`
    if (ago < 28) return `${Math.floor(ago / 7)}w`
  }
  const iso = post.dateISO ?? dayToDateISO(post.year, Math.max(1, post.day))
  return fmtDate(iso).replace(/ \d{4}$/, '')
}

export function FeedScreen(props: { beatTeamId?: string } = {}): JSX.Element {
  const client = useClient()
  const nav = useNav()
  // Arriving from a club's page opens that club's beat.
  const [tab, setTab] = useState<Tab>(props.beatTeamId ? 'beat' : 'foryou')
  const [account, setAccount] = useState<string | null>(null)
  const [article, setArticle] = useState<string | null>(null)
  const { data, loading, error, refetch } = useScreenData<FeedView>(
    () => client.getFeed(),
    (r) => (r.type === 'feed' ? r.feed : null)
  )

  const toggleSave = useCallback(
    (postId: string): void => {
      void (async () => {
        await client.toggleSaveFeedPost(postId)
        refetch()
      })()
    },
    [client, refetch]
  )

  const toggleFollow = useCallback(
    (authorId: string): void => {
      void (async () => {
        await client.toggleFollowAuthor(authorId)
        refetch()
      })()
    },
    [client, refetch]
  )

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.feed')}>
        <span className="muted small">
          {account ? 'Viewing one account' : TABS.find((t) => t.id === tab)?.hint}
        </span>
      </ScreenHeader>
      <ScreenStateNotices loading={loading && !data} error={error} empty={false} emptyText="" />
      {data && (
        <FeedBody
          feed={data}
          tab={tab}
          setTab={(t) => { setTab(t); setAccount(null) }}
          account={account}
          setAccount={setAccount}
          onTeam={(id) => nav.navigate('teamInfo', { teamId: id })}
          onPlayer={(id) => nav.navigate('player', { playerId: id })}
          onFollow={toggleFollow}
          onSave={toggleSave}
          article={article}
          {...(props.beatTeamId ? { beatTeamId: props.beatTeamId } : {})}
          onArticle={(id) => { setArticle(id); setTab('beat'); setAccount(null) }}
          onArticleShown={() => setArticle(null)}
        />
      )}
    </section>
  )
}

function FeedBody(props: {
  feed: FeedView
  tab: Tab
  setTab: (t: Tab) => void
  account: string | null
  setAccount: (id: string | null) => void
  onTeam: (teamId: string) => void
  onPlayer: (playerId: string) => void
  onFollow: (authorId: string) => void
  onSave: (postId: string) => void
  article: string | null
  beatTeamId?: string
  onArticle: (articleId: string) => void
  onArticleShown: () => void
}): JSX.Element {
  const { feed, tab, account } = props
  const following = useMemo(() => new Set(feed.following ?? []), [feed.following])
  const savedIds = useMemo(() => new Set((feed.saved ?? []).map((p) => p.id)), [feed.saved])

  // "Today" is the newest post on the timeline — the feed has no clock of its
  // own, and every stamp is relative to the top of the stream anyway.
  const newest = feed.posts[0]
  const today = newest?.day ?? 0
  const thisYear = newest?.year ?? 0

  const posts = useMemo(() => {
    if (account) return feed.posts.filter((p) => p.authorId === account)
    switch (tab) {
      case 'following':
        return feed.posts.filter((p) => p.authorId && following.has(p.authorId))
      case 'media':
        return feed.posts.filter((p) => (p.channel ?? 'feed') === 'feed')
      case 'wire':
        return feed.posts.filter((p) => p.channel === 'wire')
      case 'saved':
        return feed.saved ?? []
      default:
        return feed.posts
    }
  }, [feed.posts, feed.saved, tab, account, following])

  // The timeline holds up to 400 posts; drawing them all made the Feed the slowest screen to open (docs/PERF.md).
  // The newest page draws at once, and the next one comes in as you scroll to the end (or press the button).
  const [shown, setShown] = useState(FEED_PAGE)
  useEffect(() => setShown(FEED_PAGE), [tab, account])
  const moreRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = moreRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setShown((n) => n + FEED_PAGE) }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [shown, posts.length])

  const [likes, setLikes] = useState<Set<string>>(readLikes)
  const like = useCallback((id: string): void => {
    setLikes((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try { localStorage.setItem(LS_LIKES, JSON.stringify([...next])) } catch { /* ignore */ }
      return next
    })
  }, [])

  // Inline video: one renderer for the whole timeline, moved into the clip post most in view (InlineClips.tsx).
  const inline = useInlineFeed(useClient())

  const authorOf = (id: string | undefined): FeedAuthor | undefined => (id ? feed.authors[id] : undefined)
  const focused = account ? authorOf(account) : undefined
  // The rail toggles: the account you are viewing is marked, and pressing it
  // again returns to the timeline (it used to do nothing).
  const openFromRail = (id: string): void => props.setAccount(account === id ? null : id)

  return (
    <InlineFeedProvider value={inline}>
    <div className="feed-layout">
      <div className="feed-column">
        <nav className="feed-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={!account && tab === t.id}
              className={`feed-tab${!account && tab === t.id ? ' active' : ''}`}
              onClick={() => props.setTab(t.id)}
              title={t.hint}
            >
              {t.label}
              {t.id === 'following' && following.size > 0 && (
                <span className="feed-tab-count">{following.size}</span>
              )}
              {t.id === 'saved' && savedIds.size > 0 && (
                <span className="feed-tab-count">{savedIds.size}</span>
              )}
            </button>
          ))}
        </nav>

        {focused && (
          <AccountHeader
            author={focused}
            posts={feed.posts.filter((p) => p.authorId === focused.id).length}
            following={following.has(focused.id)}
            onFollow={() => props.onFollow(focused.id)}
            onBack={() => props.setAccount(null)}
          />
        )}

        {tab === 'beat' && !account ? (
          <BeatReader
            articleId={props.article}
            onArticleShown={props.onArticleShown}
            {...(props.beatTeamId ? { teamId: props.beatTeamId } : {})}
          />
        ) : posts.length === 0 ? (
          <EmptyTimeline tab={tab} account={!!account} followed={following.size} />
        ) : (
          posts.slice(0, shown).map((p) => (
            <PostCard
              key={p.id}
              post={p}
              author={authorOf(p.authorId)}
              clubAbbr={clubAbbr(feed, p.teamId)}
              stamp={stamp(p, today, thisYear)}
              body={p.body}
              liked={likes.has(p.id)}
              saved={savedIds.has(p.id)}
              following={!!p.authorId && following.has(p.authorId)}
              onLike={() => like(p.id)}
              onSave={() => props.onSave(p.id)}
              onFollow={() => p.authorId && props.onFollow(p.authorId)}
              onAccount={p.authorId && p.authorId !== account ? () => props.setAccount(p.authorId!) : undefined}
              onTeam={props.onTeam}
              onPlayer={props.onPlayer}
              onArticle={props.onArticle}
              numbers={p.numbersId ? feed.numbers?.[p.numbersId] : undefined}
              clubColors={feed.clubColors}
            />
          ))
        )}
        {!(tab === 'beat' && !account) && posts.length > shown && (
          <button ref={moreRef} className="btn btn-sm feed-more" onClick={() => setShown((n) => n + FEED_PAGE)}>
            {t('feed.showOlder', { count: Math.min(FEED_PAGE, posts.length - shown) })}
          </button>
        )}
      </div>

      <aside className="feed-rail">
        <WhoToFollow
          feed={feed}
          following={following}
          onFollow={props.onFollow}
          onAccount={openFromRail}
          current={account}
        />
        <Trending feed={feed} onTeam={props.onTeam} />
        {following.size > 0 && (
          <FollowingList
            feed={feed}
            following={following}
            onFollow={props.onFollow}
            onAccount={openFromRail}
            current={account}
          />
        )}
      </aside>
    </div>
    </InlineFeedProvider>
  )
}

/* ────────────────────────── the post ────────────────────────── */

function PostCard(props: {
  post: FeedView['posts'][number]
  author: FeedAuthor | undefined
  /** The subject club's abbreviation, for the crest tile's fallback text. */
  clubAbbr: string
  stamp: string
  body: string
  liked: boolean
  saved: boolean
  following: boolean
  onLike: () => void
  onSave: () => void
  onFollow: () => void
  /** Absent on the account's own timeline: the author is already the view, so
   *  his avatar and name are not links (QA: "Open @handle" did nothing there). */
  onAccount?: (() => void) | undefined
  onTeam: (teamId: string) => void
  onPlayer: (playerId: string) => void
  onArticle: (articleId: string) => void
  /** The chart this post carries, while the piece is still kept. */
  numbers?: NonNullable<FeedView['numbers']>[string] | undefined
  clubColors?: FeedView['clubColors'] | undefined
}): JSX.Element {
  const { post, author } = props
  const meta = kindMeta(author?.kind ?? 'wire')
  const likes = (post.engagement?.likes ?? 0) + (props.liked ? 1 : 0)
  return (
    <article className="feed-post">
      {props.onAccount ? (
        <button className="feed-avatar-btn" onClick={props.onAccount} title={`Open @${author?.handle ?? ''}`}>
          <AccountAvatar author={author} abbr={props.clubAbbr} size={44} />
        </button>
      ) : (
        <div className="feed-avatar-btn" style={{ cursor: 'default' }}>
          <AccountAvatar author={author} abbr={props.clubAbbr} size={44} />
        </div>
      )}
      <div className="feed-post-main">
        <div className="feed-post-head">
          {props.onAccount ? (
            <button className="feed-name" onClick={props.onAccount}>
              {author?.name ?? 'Unknown'}
            </button>
          ) : (
            <span className="feed-name" style={{ cursor: 'default' }}>{author?.name ?? 'Unknown'}</span>
          )}
          <VerifiedBadge kind={author?.kind ?? 'wire'} />
          <span className="feed-handle">@{author?.handle ?? post.authorId}</span>
          <span className="feed-dot">·</span>
          <span className="feed-stamp">{props.stamp}</span>
          <span className="feed-kind" style={{ color: meta.color, borderColor: meta.color }}>
            {meta.label}
          </span>
          {post.rare && <span className="feed-rare">FIRST</span>}
          {post.authorId && (
            <button
              className={`feed-follow sm${props.following ? ' on' : ''}`}
              onClick={props.onFollow}
              title={props.following
                ? `Unfollow @${author?.handle ?? ''} — their posts stop reaching your inbox`
                : `Follow @${author?.handle ?? ''} — their posts land in your inbox`}
            >
              {props.following ? 'Following' : 'Follow'}
            </button>
          )}
        </div>

        <div className={`feed-body${post.highlight?.kind === 'top5' ? ' pre' : ''}`}>
          <Linkify text={props.body} />
        </div>
        {post.highlight && <ClipTile post={post} body={props.body} />}
        {props.numbers && <NumbersStory finding={props.numbers} colors={props.clubColors ?? {}} chartOnly height={280} />}

        <div className="feed-actions">
          <button
            className={`feed-action${props.liked ? ' liked' : ''}`}
            onClick={props.onLike}
            title={props.liked ? 'Undo' : 'Like this post'}
          >
            <Icon size={14}><Icons.Heart /></Icon> {fmtCount(likes)}
          </button>
          <span className="feed-action static" title="Reposts">
            <Icon size={14}><Icons.Trade /></Icon> {fmtCount(post.engagement?.reposts ?? 0)}
          </span>
          <button
            className={`feed-action${props.saved ? ' saved' : ''}`}
            onClick={props.onSave}
            aria-pressed={props.saved}
            title={props.saved ? 'Saved. Press to unsave' : 'Save this post'}
          >
            <Icon size={14}><Icons.Bookmark /></Icon> {props.saved ? 'Saved' : 'Save'}
          </button>
          <span className="feed-spacer" />
          {post.articleId && (
            <button className="feed-link" onClick={() => props.onArticle(post.articleId!)} title="Open the article in The Beat">
              <Icon size={14}><Icons.News /></Icon> read
            </button>
          )}
          {post.playerId && (
            <button className="feed-link" onClick={() => props.onPlayer(post.playerId!)}>
              <Icon size={14}><Icons.Person /></Icon> profile
            </button>
          )}
          {post.teamId && (
            <button className="feed-link" onClick={() => props.onTeam(post.teamId!)}>
              <TeamCrest
                className="crest"
                teamId={post.teamId}
                abbr={props.clubAbbr}
                style={{ width: 16, height: 16, fontSize: 7 }}
              />
              {props.clubAbbr || 'club'}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

/** A highlights post's clip: a dark tile with a play button that opens the player (HighlightPlayer.tsx). */
function ClipTile({ post, body }: { post: FeedView['posts'][number]; body: string }): JSX.Element {
  const h = post.highlight!
  const top5 = h.kind === 'top5'
  // the Top 5's lines, best first ("1. Name (ABC), overtime winner vs DEF" → the text after the number)
  const lines = top5 ? body.split('\n').slice(1).map((l) => l.replace(/^\d+\.\s*/, '')).reverse() : undefined
  // plays inline in the timeline; a tap opens the full player with the cameras
  return (
    <InlineClip top5={top5} ask={{
      title: top5 ? t('highlights.top5') : h.kind === 'prospect' ? t('highlights.prospects') : t('highlights.title'),
      momentIds: h.momentIds,
      ...(lines ? { labels: lines } : {}),
    }} />
  )
}

/** The badge. Colour IS the information — see KIND_META. */
function VerifiedBadge({ kind }: { kind: string }): JSX.Element {
  const meta = kindMeta(kind)
  return (
    <span className="feed-verified" style={{ color: meta.color }} title={`Verified ${meta.label.toLowerCase()} account`}>
      <Icon size={14}><Icons.Check /></Icon>
    </span>
  )
}

/** The club wears its crest. Everyone else — including the man who runs the
 *  club — is a person, and wears initials in his account's colour. */
function AccountAvatar(props: {
  author: FeedAuthor | undefined
  abbr?: string
  size: number
}): JSX.Element {
  const { author, size } = props
  const kind = author?.kind ?? 'wire'
  const teamId = kind === 'club' ? author?.id.split(':')[1] : undefined
  if (teamId) {
    return (
      <TeamCrest
        className="crest feed-avatar"
        teamId={teamId}
        abbr={props.abbr ?? author?.outlet?.split('· ')[1] ?? ''}
        style={{ width: size, height: size, fontSize: size * 0.3 }}
      />
    )
  }
  const meta = kindMeta(kind)
  const label = (author?.name ?? '??')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
  return (
    <span
      className="feed-avatar disc"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.34),
        color: meta.color,
        borderColor: meta.color,
      }}
    >
      {label}
    </span>
  )
}

/* ────────────────────────── account profile ────────────────────────── */

function AccountHeader(props: {
  author: FeedAuthor
  posts: number
  following: boolean
  onFollow: () => void
  onBack: () => void
}): JSX.Element {
  const { author } = props
  const meta = kindMeta(author.kind)
  return (
    <div className="feed-profile">
      <button className="feed-profile-back" onClick={props.onBack}>
        <Icon size={14}><Icons.Back /></Icon> Back to the timeline
      </button>
      <div className="feed-profile-row">
        <AccountAvatar author={author} size={56} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="feed-post-head">
            <span className="feed-name lg">{author.name}</span>
            <VerifiedBadge kind={author.kind} />
            <span className="feed-kind" style={{ color: meta.color, borderColor: meta.color }}>{meta.label}</span>
          </div>
          <div className="feed-handle">@{author.handle} · {author.outlet}</div>
          {author.bio && <p className="feed-bio">{author.bio}</p>}
          <div className="feed-profile-stats">
            <span><strong>{fmtCount(authorFollowers(author))}</strong> followers</span>
            <span><strong>{props.posts}</strong> posts on your timeline</span>
          </div>
        </div>
        <button className={`feed-follow${props.following ? ' on' : ''}`} onClick={props.onFollow}>
          {props.following ? 'Following' : 'Follow'}
        </button>
      </div>
    </div>
  )
}

/* ────────────────────────── the rails ────────────────────────── */

function AccountRow(props: {
  author: FeedAuthor
  following: boolean
  current?: boolean
  onFollow: () => void
  onAccount: () => void
}): JSX.Element {
  const meta = kindMeta(props.author.kind)
  return (
    <div className={`feed-suggest${props.current ? ' current' : ''}`}>
      <button
        className="feed-suggest-id"
        onClick={props.onAccount}
        aria-pressed={!!props.current}
        title={props.current ? 'Viewing this account — press again for the timeline' : `Open @${props.author.handle}`}
      >
        <AccountAvatar author={props.author} size={32} />
        <span style={{ minWidth: 0 }}>
          <span className="feed-suggest-name">
            <span className="feed-suggest-text">{props.author.name}</span>
            <VerifiedBadge kind={props.author.kind} />
          </span>
          <span className="feed-suggest-sub">
            @{props.author.handle} · <span style={{ color: meta.color }}>{meta.label}</span>
          </span>
        </span>
      </button>
      <button
        className={`feed-follow sm${props.following ? ' on' : ''}`}
        onClick={props.onFollow}
        title={props.following ? 'Unfollow' : 'Follow'}
      >
        {props.following ? 'Following' : 'Follow'}
      </button>
    </div>
  )
}

function WhoToFollow(props: {
  feed: FeedView
  following: Set<string>
  onFollow: (id: string) => void
  onAccount: (id: string) => void
  /** The account being viewed, marked in the rail. */
  current?: string | null
}): JSX.Element {
  // Suggest the loudest accounts you don't already follow: recent activity on
  // your own timeline first, then reach. A directory sorted by nothing is a
  // phone book; this is a recommendation.
  const suggestions = useMemo(() => {
    const activity = new Map<string, number>()
    for (const p of props.feed.posts.slice(0, 80)) {
      if (!p.authorId) continue
      activity.set(p.authorId, (activity.get(p.authorId) ?? 0) + 1)
    }
    return Object.values(props.feed.authors)
      .filter((a) => !props.following.has(a.id))
      .sort((a, b) =>
        (activity.get(b.id) ?? 0) - (activity.get(a.id) ?? 0) ||
        authorFollowers(b) - authorFollowers(a))
      .slice(0, 6)
  }, [props.feed, props.following])

  if (suggestions.length === 0) return <></>
  return (
    <div className="feed-rail-card">
      <div className="feed-rail-head">Who to follow</div>
      {suggestions.map((a) => (
        <AccountRow
          key={a.id}
          author={a}
          following={false}
          current={props.current === a.id}
          onFollow={() => props.onFollow(a.id)}
          onAccount={() => props.onAccount(a.id)}
        />
      ))}
      <p className="feed-rail-note">
        Followed accounts reach your inbox. The biggest stories reach it either way.
      </p>
    </div>
  )
}

function FollowingList(props: {
  feed: FeedView
  following: Set<string>
  onFollow: (id: string) => void
  onAccount: (id: string) => void
  /** The account being viewed, marked in the rail. */
  current?: string | null
}): JSX.Element {
  const rows = useMemo(
    () => [...props.following].map((id) => props.feed.authors[id]).filter((a): a is FeedAuthor => !!a),
    [props.feed.authors, props.following]
  )
  if (rows.length === 0) return <></>
  return (
    <div className="feed-rail-card">
      <div className="feed-rail-head">You follow {rows.length}</div>
      {rows.slice(0, 10).map((a) => (
        <AccountRow
          key={a.id}
          author={a}
          following
          current={props.current === a.id}
          onFollow={() => props.onFollow(a.id)}
          onAccount={() => props.onAccount(a.id)}
        />
      ))}
    </div>
  )
}

function Trending(props: { feed: FeedView; onTeam: (teamId: string) => void }): JSX.Element {
  // Real trending: which clubs the recent timeline is actually about. The
  // club accounts double as the name/abbr directory — a crest with no label
  // beside it is a coloured square, not a topic.
  const rows = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of props.feed.posts.slice(0, 60)) {
      if (!p.teamId) continue
      counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([teamId, n]) => {
        const club = props.feed.authors[`club:${teamId}`]
        return {
          teamId,
          n,
          name: club?.name ?? teamId,
          abbr: club?.outlet?.split('· ')[1] ?? '',
        }
      })
  }, [props.feed])

  if (rows.length === 0) return <></>
  return (
    <div className="feed-rail-card">
      <div className="feed-rail-head">Trending in the league</div>
      {rows.map((r, i) => (
        <button key={r.teamId} className="feed-trend" onClick={() => props.onTeam(r.teamId)} title={r.name}>
          <span className="feed-trend-rank">{i + 1}</span>
          <TeamCrest className="crest" teamId={r.teamId} abbr={r.abbr} style={{ width: 22, height: 22, fontSize: 9 }} />
          <span className="feed-trend-name">{r.name}</span>
          <span className="feed-trend-n">{r.n}</span>
        </button>
      ))}
    </div>
  )
}

function EmptyTimeline(props: { tab: Tab; account: boolean; followed: number }): JSX.Element {
  if (props.account) {
    return <div className="feed-empty">Nothing from this account on your timeline yet.</div>
  }
  if (props.tab === 'following') {
    return (
      <div className="feed-empty">
        {props.followed === 0
          ? 'You don’t follow anyone yet. Tap Follow on any account — players, clubs, reporters, rival front offices — and their posts collect here.'
          : 'The accounts you follow have been quiet. Follow a few more, or check For you.'}
      </div>
    )
  }
  if (props.tab === 'saved') {
    return <div className="feed-empty">Nothing saved yet. Press Save on a post to keep it here, clip and all.</div>
  }
  if (props.tab === 'wire') {
    return <div className="feed-empty">The wire is quiet. Deadline week is when it stops being quiet.</div>
  }
  return (
    <div className="feed-empty">
      Quiet timeline. The feed lights up when something genuinely unexpected happens — keep
      playing; the league will give people something to talk about.
    </div>
  )
}


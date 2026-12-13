import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { LucideArrowUpRight, LucidePlay, LucideX } from '@lucide/angular';
import { Movie, YOUTUBE_VIDEO_KEY } from '../../core/models/schedule';

interface PlayableVideo {
  key?: string;
  name: string;
  type: string;
  url: string;
  thumbnail?: string;
  official?: boolean;
}

const videoTypes: Readonly<Record<string, string>> = {
  Trailer: 'Trailer', Teaser: 'Teaser', Clip: 'Clipe', Featurette: 'Vídeo extra',
  'Behind the Scenes': 'Bastidores', Bloopers: 'Erros de gravação', 'Opening Credits': 'Abertura',
};

function youtubeKey(url: string): string | undefined {
  const parsed = URL.parse(url);
  if (parsed?.protocol !== 'https:') return;
  const [route, id] = parsed.pathname.slice(1).split('/');
  const host = parsed.hostname.replace(/^www\./, '');
  const key = host === 'youtu.be' ? route
    : route === 'watch' && host === 'youtube.com' ? parsed.searchParams.get('v')
    : ['youtube.com', 'youtube-nocookie.com'].includes(host) && ['embed', 'shorts'].includes(route) ? id : undefined;
  return key && YOUTUBE_VIDEO_KEY.test(key) ? key : undefined;
}

const thumbnail = (key: string) => 'https://i.ytimg.com/vi/' + key + '/hqdefault.jpg';

@Component({
  selector: 'cine-movie-videos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideArrowUpRight, LucidePlay, LucideX],
  styles: ':host { display: contents; }',
  templateUrl: './movie-videos.html',
})
export class MovieVideos {
  readonly movie = input.required<Movie>();
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly opened = signal(false);
  protected readonly playing = signal(false);
  protected readonly selectedIndex = signal(0);
  protected readonly failedImages = signal<ReadonlySet<string>>(new Set());
  protected readonly videos = computed<PlayableVideo[]>(() => {
    const movie = this.movie();
    const videos = movie.tmdbVideos?.filter(video => YOUTUBE_VIDEO_KEY.test(video.key));
    if (videos?.length) return videos.map(video => ({
      ...video, type: Object.hasOwn(videoTypes, video.type) ? videoTypes[video.type] : video.type,
      url: 'https://www.youtube.com/watch?v=' + video.key, thumbnail: thumbnail(video.key),
    }));
    if (!movie.trailerUrl) return [];
    const key = youtubeKey(movie.trailerUrl);
    return [{ key, name: 'Trailer de ' + movie.title, type: 'Trailer', url: movie.trailerUrl,
      thumbnail: key ? thumbnail(key) : undefined }];
  });
  protected readonly selected = computed(() => this.videos()[this.selectedIndex()] ?? this.videos()[0]);
  protected readonly embed = computed(() => {
    const key = this.selected()?.key;
    return this.playing() && key && YOUTUBE_VIDEO_KEY.test(key)
      ? this.sanitizer.bypassSecurityTrustResourceUrl('https://www.youtube-nocookie.com/embed/' + key + '?autoplay=1&playsinline=1&rel=0')
      : undefined;
  });

  protected open(dialog: HTMLDialogElement): void {
    this.select(0);
    this.opened.set(true);
    dialog.showModal();
  }

  protected select(index: number): void {
    this.playing.set(false);
    this.selectedIndex.set(index);
  }

  protected close(opener: HTMLElement): void {
    this.opened.set(false);
    this.playing.set(false);
    opener.focus();
  }

  protected closeOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX >= bounds.right
      || event.clientY < bounds.top || event.clientY >= bounds.bottom) dialog.close();
  }

  protected markImageFailed(url: string): void {
    this.failedImages.update(failed => new Set([...failed, url]));
  }
}

import { Component, Input } from '@angular/core';
import { CharacterService } from '../character.service';

/** Where a portrait that can't be shown is replaced. */
export const PORTRAIT_PLACEHOLDER = '/assets/general/portrait-placeholder.svg';
/** A ship's or a vehicle's (`<charsheet-image placeholder="ship">`): not a person's silhouette. */
export const SHIP_PLACEHOLDER = '/assets/general/ship-placeholder.svg';
const PLACEHOLDERS: Record<string, string> = { ship: SHIP_PLACEHOLDER };

/**
 * Whether an image path can load here: absolute paths, http(s) and data URLs. Foundry exports
 * carry paths relative to a Foundry server (`icons/svg/mystery-man.svg`, `systems/...`), which
 * here would fetch the app's own index.html.
 */
export function loadableImage(src: unknown): src is string {
  return typeof src === 'string' && /^(\/|https?:\/\/|data:image\/|blob:)/i.test(src.trim());
}

@Component({
  selector: 'app-imagefield',
  standalone: true,
  imports: [],
  templateUrl: './imagefield.component.html',
  styleUrl: './imagefield.component.scss'
})
export class ImagefieldComponent {
  @Input() field: string = "";
  @Input() context: string = "";
  @Input() pattern: string = "";
  /** Which "no portrait" card: a person's (default) or `ship`. */
  @Input() placeholder: string = "";
  public value: string = PORTRAIT_PLACEHOLDER;
  public alt = '';

  constructor(
    private char: CharacterService,
  ){}

  ngOnInit(){
    let v = this.char.getField(this.field);
    if (this.pattern.length > 0 && typeof v === 'string' && v.length) {
      v = this.pattern.replace('{{field}}', v);
    }
    this.value = loadableImage(v) ? v : this.none;
    const name = this.char.getField('name');
    this.alt = typeof name === 'string' && name.trim() ? name.trim() : '';
  }

  private get none(): string {
    return PLACEHOLDERS[this.placeholder] || PORTRAIT_PLACEHOLDER;
  }

  /** The "no portrait" card is line art (the dark sheets turn it over); a portrait never is. */
  get isPlaceholder(): boolean {
    return this.value === this.none;
  }

  /** A path that 404s (or answers with the app's HTML) shows the placeholder instead. */
  broken() {
    if (this.value !== this.none) this.value = this.none;
  }
}

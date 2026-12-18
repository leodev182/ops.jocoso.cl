import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, concatMap, EMPTY, from, of, switchMap } from 'rxjs';
import { MercadolibreService } from '../../../mercadolibre/services/mercadolibre.service';
import { ProductsService } from '../../services/products.service';
import { MlCatalogProduct, MlItem, MlVariation, ProductVariant, VariantMapping } from '../../../../core/models/product.model';

interface MappingRow {
  mlVariationId: string | null;
  mlLabel: string;
  mlQuantity: number;
  localVariantId: string;
}

export interface MlLinkPayload {
  mlItemId: string;
  variantMappings: VariantMapping[];
}

@Component({
  selector: 'app-ml-link-modal',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './ml-link-modal.component.html',
  styleUrl: './ml-link-modal.component.scss',
})
export class MlLinkModalComponent {
  @Input() localVariants: ProductVariant[] = [];
  @Output() confirmed = new EventEmitter<MlLinkPayload>();
  /** URLs de imágenes elegidas desde el catálogo de ML o subidas a Cloudinary */
  @Output() imagesSelected = new EventEmitter<string[]>();
  @Output() cancel = new EventEmitter<void>();

  searchQuery = '';
  isSearching = false;
  searchResults: MlItem[] = [];
  searchError = '';
  searched = false;

  selectedItem: MlItem | null = null;
  mappingRows: MappingRow[] = [];

  // Cascada: publicaciones propias → catálogo de ML → subir imágenes.
  // Solo se muestra una fuente a la vez para no mezclar orígenes.
  catalogResults: MlCatalogProduct[] = [];
  selectedCatalog: MlCatalogProduct | null = null;
  showUpload = false;
  uploadedUrls: string[] = [];
  isUploading = false;
  uploadError = '';

  constructor(
    private mlService: MercadolibreService,
    private productsService: ProductsService,
  ) {}

  onSearch(): void {
    if (!this.searchQuery.trim()) return;
    this.isSearching = true;
    this.searchError = '';
    this.searched = false;
    this.selectedItem = null;
    this.mappingRows = [];
    this.searchResults = [];
    this.catalogResults = [];
    this.selectedCatalog = null;
    this.showUpload = false;

    const query = this.searchQuery.trim();
    this.mlService.searchItems(query).pipe(
      switchMap(items => items.length
        ? of({ items, catalog: [] as MlCatalogProduct[] })
        : this.mlService.searchCatalog(query).pipe(switchMap(catalog => of({ items, catalog })))),
      catchError(() => {
        this.searchError = 'Error al buscar en MercadoLibre. Verifica que la cuenta esté conectada.';
        this.isSearching = false;
        return EMPTY;
      }),
    ).subscribe(({ items, catalog }) => {
      this.searchResults = items;
      this.catalogResults = catalog;
      this.showUpload = !items.length && !catalog.length;
      this.isSearching = false;
      this.searched = true;
    });
  }

  onSelectItem(item: MlItem): void {
    this.selectedItem = item;
    this.searchResults = [];

    if (!item.variations?.length) {
      this.mappingRows = [{
        mlVariationId: null,
        mlLabel: 'Producto simple (sin variaciones ML)',
        mlQuantity: item.available_quantity,
        localVariantId: '',
      }];
    } else {
      this.mappingRows = item.variations.map((v: MlVariation) => ({
        mlVariationId: String(v.id),
        mlLabel: v.attribute_combinations.map(a => `${a.name}: ${a.value_name}`).join(' / '),
        mlQuantity: v.available_quantity,
        localVariantId: '',
      }));
    }
  }

  onSelectCatalog(product: MlCatalogProduct): void {
    this.selectedCatalog = product;
  }

  onUseCatalogImages(): void {
    if (!this.selectedCatalog) return;
    this.imagesSelected.emit(this.selectedCatalog.pictures.map(p => p.url));
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;

    this.isUploading = true;
    this.uploadError = '';
    from(files).pipe(
      concatMap(file => this.productsService.uploadImage(file)),
      catchError(() => {
        this.uploadError = 'No se pudo subir una de las imágenes.';
        this.isUploading = false;
        return EMPTY;
      }),
    ).subscribe({
      next: res => this.uploadedUrls = [...this.uploadedUrls, res.url],
      complete: () => this.isUploading = false,
    });
  }

  removeUploaded(url: string): void {
    this.uploadedUrls = this.uploadedUrls.filter(u => u !== url);
  }

  onSaveUploaded(): void {
    if (!this.uploadedUrls.length) return;
    this.imagesSelected.emit(this.uploadedUrls);
  }

  onConfirm(): void {
    if (!this.selectedItem || !this.canConfirm) return;
    this.confirmed.emit({
      mlItemId: this.selectedItem.id,
      variantMappings: this.mappingRows
        .filter(r => r.localVariantId)
        .map(r => ({ localVariantId: r.localVariantId, mlVariationId: r.mlVariationId })),
    });
  }

  get canConfirm(): boolean {
    return !!this.selectedItem && this.mappingRows.some(r => r.localVariantId);
  }
}

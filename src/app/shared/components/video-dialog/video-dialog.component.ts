import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { VideoDialogData } from '@type/Dialog';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

@Component({
  selector: 't-video-dialog',
  templateUrl: './video-dialog.component.html',
  styleUrl: './video-dialog.component.scss',
})
export class VideoDialogComponent {
  private static readonly youtubeVideoKeyPattern = /^[A-Za-z0-9_-]{1,64}$/;

  private readonly data = inject(MAT_DIALOG_DATA) as VideoDialogData;
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly SafeUrl: SafeResourceUrl | null =
    VideoDialogComponent.youtubeVideoKeyPattern.test(this.data.video.key)
      ? this.sanitizer.bypassSecurityTrustResourceUrl(
          `https://www.youtube.com/embed/${this.data.video.key}?autoplay=1`,
        )
      : null;
}

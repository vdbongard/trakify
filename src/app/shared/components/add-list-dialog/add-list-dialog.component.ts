import { Component, inject, signal } from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { FormsModule } from '@angular/forms';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 't-list-dialog',
  imports: [FormsModule, MatDialogModule, MatInputModule, MatButtonModule],
  templateUrl: './add-list-dialog.component.html',
  styleUrl: './add-list-dialog.component.scss',
})
export class AddListDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<AddListDialogComponent>);

  name = signal('');

  createList(): void {
    if (!this.name()) return;
    this.dialogRef.close({ name: this.name() });
  }
}

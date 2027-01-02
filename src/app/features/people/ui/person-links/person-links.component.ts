import { Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { PersonLink } from '@type/Person';

@Component({
  selector: 't-person-links',
  imports: [MatButtonModule],
  templateUrl: './person-links.component.html',
  styleUrl: './person-links.component.scss',
})
export class PersonLinksComponent {
  links = input<PersonLink[]>([]);
}

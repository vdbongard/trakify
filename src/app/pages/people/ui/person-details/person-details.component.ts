import { DatePipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { calculateAge, formatHeightMeters } from '../../person-details.helpers';

@Component({
  selector: 't-person-details',
  imports: [DatePipe],
  templateUrl: './person-details.component.html',
  styleUrl: './person-details.component.scss',
})
export class PersonDetailsComponent {
  birthday = input<string | null>();
  deathday = input<string | null>();
  birthplace = input<string | null>();
  height = input<number | null>();

  formattedHeight = computed(() => formatHeightMeters(this.height()));

  hasDetails = computed(() =>
    Boolean(
      this.birthday()?.trim() ||
      this.deathday()?.trim() ||
      this.birthplace()?.trim() ||
      this.formattedHeight(),
    ),
  );

  currentAge = computed(() => (this.deathday() ? undefined : calculateAge(this.birthday())));

  ageAtDeath = computed(() =>
    this.deathday() ? calculateAge(this.birthday(), this.deathday()) : undefined,
  );
}

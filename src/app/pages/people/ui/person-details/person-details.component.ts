import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { calculateAge, formatHeightMeters } from '../../person-details.helpers';
import { PersonStateService } from '../../person-state.service';

@Component({
  selector: 't-person-details',
  imports: [DatePipe],
  templateUrl: './person-details.component.html',
  styleUrl: './person-details.component.scss',
})
export class PersonDetailsComponent {
  private readonly state = inject(PersonStateService);

  formattedHeight = computed(() => formatHeightMeters(this.state.height()));

  hasDetails = computed(() =>
    Boolean(
      this.state.birthday()?.trim() ||
      this.state.deathday()?.trim() ||
      this.state.birthplace()?.trim() ||
      this.formattedHeight(),
    ),
  );

  currentAge = computed(() =>
    this.state.deathday() ? undefined : calculateAge(this.state.birthday()),
  );

  ageAtDeath = computed(() =>
    this.state.deathday() ? calculateAge(this.state.birthday(), this.state.deathday()) : undefined,
  );

  birthday = this.state.birthday;
  deathday = this.state.deathday;
  birthplace = this.state.birthplace;
}

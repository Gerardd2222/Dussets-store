// Contraseñas que aparecen primero en las listas de filtraciones (y variantes locales: Colombia,
// Latinoamérica, Roblox). Solo las de 8 caracteres o más: las cortas ya se rechazan por longitud.
export const COMMON_PASSWORDS = new Set(
  `12345678 123456789 1234567890 12345678910 123123123 11111111 00000000 88888888 87654321 11223344 12341234 12121212
  147258369 159753456 123456789a a123456789 1q2w3e4r 1q2w3e4r5t 1qaz2wsx zaq12wsx qwertyui qwertyuiop qwerty123 qwerty12
  asdfghjk asdfghjkl zxcvbnm1 zxcvbnm123 password password1 password12 password123 passw0rd p@ssw0rd p@ssword
  iloveyou iloveyou1 sunshine princess football baseball superman trustno1 welcome1 welcome123 admin123 administrator
  letmein1 dragon123 monkey123 shadow12 master12 michael1 jennifer computer whatever starwars charlie1 jordan23
  abcdefgh abcd1234 abc12345 abc123456 aa123456 1234abcd qazwsxedc 1234qwer q1w2e3r4 q1w2e3r4t5 a1b2c3d4
  contraseña contrasena contraseña1 contrasena1 contrasena123 contraseña123 teamo123 tequiero tequiero1 teamomucho
  colombia colombia1 colombia123 mexico123 argentina argentina1 peru1234 chile123 bogota123 medellin
  millonarios nacional1 americadecali barcelona realmadrid bocajuniors riverplate messi10 cristiano7
  chocolate estrella mariposa corazon1 princesa princesa1 amigos123 familia1 dios1234 jesus123 felicidad
  roblox12 roblox123 roblox1234 robloxroblox robux123 robux1234 freerobux bloxfruits blox1234 minecraft
  minecraft1 fortnite fortnite1 pokemon1 naruto123 gokussj1 dussets dussets1 dussets123 dussetsstore`
    .split(/\s+/)
    .filter(Boolean),
);

/** Palabras que, con solo números o símbolos alrededor, siguen siendo muy fáciles (p. ej. "Roblox2026!"). */
export const WEAK_BASES = new Set(
  `password contraseña contrasena qwerty asdf admin welcome letmein iloveyou teamo tequiero colombia mexico
  argentina roblox robux blox dussets minecraft fortnite pokemon dragon monkey master shadow princesa princess
  football futbol baseball superman batman america nacional millonarios`.split(/\s+/).filter(Boolean),
);

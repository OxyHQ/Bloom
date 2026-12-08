# Validación en el lenguaje: resumen

Aceptado y construido, 2026-12-06. El detalle está en [ADR 0007](0007-validation.md).

## La pregunta

¿Cuál es el Zod de Bloom? Poder decir qué cumple un valor (longitud, rango, patrón, una regla
propia), comprobar un valor que no viene de JSON (el modelo de un formulario) y decodificar JSON que
dice todos sus problemas, cada uno con su ruta, no solo el primero. Dentro del lenguaje y su
biblioteca estándar: sin paquete, sin dependencia, sin reflexión, y una sola fuente de verdad para
los tipos.

## Qué había

`Codable` se deriva en compilación (`codable.rs`) y decodifica campo a campo, pero lanza al primer
campo mal (`DecodingError` con el nombre del tipo, no la ruta del JSON). No había restricciones ni
forma de validar un valor que no viniera de JSON.

## Decisión

Una conformidad `Validatable`, derivada como `Codable`, con las restricciones como atributos junto al
campo (el estilo de `@CodingKey`):

```swift
public struct Signup: Codable, Validatable {
  @MinLength(2) @MaxLength(40) public let name: String
  @Email public let email: String
  @Min(18) public let age: Int
  @Refine(isStrong, "Too weak", code: "weak") public let password: String
  @Valid public let address: Address?
}

Signup.validate(draft)                      // [ValidationIssue]: todos los problemas
try JSON.decode(Signup.self, from: text)    // lanza ValidationError con todos
```

- Once atributos ortogonales: `@Min/@Max`, `@MinLength/@MaxLength`, `@MinCount/@MaxCount`,
  `@Pattern`, `@Email`, `@Url`, `@Refine`, `@Valid`; cada uno vale para un tipo de campo y es un error
  de compilación en otro (B0834). Todos aceptan `message:`.
- `@Refine(funcion, "mensaje")` nombra una función (un error de tipo sale en el atributo); en la
  struct admite `path:` para reglas entre campos. Para reglas sobre los elementos de una lista se usa
  una struct `@Transparent` pequeña con su propio atributo y `@Valid`.
- `@Valid` es explícito porque la derivación es por archivo y no sabe si un tipo es una struct
  `Validatable` o un enum; sin él hay un aviso (B0838), y sobre un tipo que no lo es un error (B0839).
- `ValidationIssue { path, code, message }`; la ruta usa la clave JSON (`address.street`, `tags[2]`).
- `T.decode` de un tipo `Decodable` y `Validatable` valida: lee todos los campos y lanza un solo
  `ValidationError`, así que `JSON.decode` y `HTTPClient` validan sin llamadas nuevas.
- Mensajes por `String.localized`: claves `validation.<code>` con el inglés como texto por defecto.
- Sin alocar en el caso feliz salvo el `ValidationReport`: la ruta se une solo al entrar en un valor
  anidado y al registrar un problema.
- `@Pattern` se comprueba en compilación (sintaxis de JS), no se ejecuta.

## Frente a Zod (lo que no hay)

Esquemas como valores (`extend`, `pick`, `partial`), transformaciones y coerción, uniones como
construcción de validación, refinamientos asíncronos, límites exclusivos y validadores como `uuid` o
`datetime` (se cubren con `@Refine` o `@Pattern`), y los mensajes de tipo incorrecto salen en inglés
(los códigos sí son estables). En un campo de tipo `Validatable` sin `@Valid`, un decode da un solo
problema para todo el anidado.

## Plataformas

Web (DOM/TS) y Kotlin funcionan con la misma derivación y la misma biblioteca escrita en Bloom. El
backend de Swift aún no: su biblioteca estándar es Swift escrito a mano (y `Codable` es el de Swift),
así que una struct `Validatable` se reporta ahí como no soportada en vez de emitir Swift que no
compila.

# S4 / R9: сверка машины с принципами BeamNG.drive

**Цель:** понять и устранить три наблюдаемых дефекта: неподвижная относительно глаз приборная панель при живом салоне, избыточная податливость несущего кузова и переворот седана в обычном повороте. Эталон здесь — открытые правила построения машин BeamNG и их физический смысл, **не** коммерческая модель конкретного автомобиля. Никакие чужие JBeam, сетки, настройки материала, звуки, текстуры или игровой код не использовались.

**Что проверено:** путь от спавна до физики, контакта, изображения и обратной связи водителю. Прямые ссылки с номерами строк ниже фиксированы на неизменном [R8, 57d414f](https://github.com/228xxx666-ai/test-dot/tree/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground). Одинаковое название подсистемы не означает одинаковые уравнения, точность или покрытие. В частности, результат расчёта S4 ниже не является результатом тестирования BeamNG.

## Три проверки исходной версии

1. **Торпеда сидела на экране.** Для панели и рулевой колонки вычисляли одну рамку из трёх точек на визуальной сетке шасси. Глаза, взгляд и вертикаль получали из ТОЙ ЖЕ матрицы. Матрица вида обращает это преобразование: при прямом взгляде и неизменном FOV точки панели имеют постоянные экранные координаты, даже при ударе. Остальная обшивка движется по узлам, поэтому дёргается относительно «замороженной» панели. Это не ошибка задержки экрана и не лечится шумом камеры. [R8: cockpit.js, 157–171][r8-eye]; [чтение в настоящей камере][r8-cam].
2. **Торпеда не была физической основой.** Массы, лонжероны, колёса и коллизии интегрируются без рендера; опорная система координат усредняет восемь узлов кузова. Ошибка заключалась в зависимости между визуальными представлениями. Для жесткости несущего кузова отдельно важны замкнутые пути нагрузок в полу, дверных проёмах и стойках; нельзя компенсировать их недостаток жёстким телом всего автомобиля или сшить двигатель с салоном насквозь. [Скелет и опоры][r8-truss], [силовые ветви][r8-body], [ориентация кузова][r8-pose].
3. **В R8 есть настоящий переворот на ровном сухом асфальте.** FWD / Touring / Road: обычный разгон педалью до 55 км/ч, далее 65% руля, 30% газа. Без препятствий, трамплина, ветра, ручника и начального пинка. На 0,75 с только два колеса нагружены >30 Н; на 2,00 с крен 61,9°, ни одной сломанной балки; на 2,25 с крен 108,8° и ноль опорных колёс, на 2,50 с — 154,2°. В момент первых 61,9° независимые передняя/задняя поперечины наклонены на 63,4°/60,5°: это не наклон камеры. [Код колес и руления R8][r8-rack].

### Сколько на самом деле весило авто

Три величины измерялись раздельно: инвентарь масс, ЦМ физически связанной машины и нагрузки на грунт. Стандартная FWD Touring на сухом Free drive: 1350,0 кг; 1234 кг подрессоренных компонентов, из них 777 кг распределены по точкам несущего остова, включая агрегированные массы; ещё 4×29 кг колёсных сборок. [Распределение R8][r8-mass], [массы колёс][r8-wheel-m], [обход соединённых масс и тензор][r8-tensor]. На момент спавна высота ЦМ 0,5993 м, но на ещё не нагруженных шинах **нельзя** измерять реальные дорожные свойства: после двух секунд покоя высота 0,5708 м; средняя колея по ступицам 1,5078 м; реакции FL/FR/RL/RR 3626/3683/2940/2981 Н, на передней оси 55,2%. Статический фактор колея/(2×высота ЦМ) = 1,321. Для контекста [NHTSA](https://crashstats.nhtsa.dot.gov/Api/Public/ViewPublication/809868#page=8) приводит 1,30–1,50 у большинства исследованных легковых; это исторический диапазон множества машин, **не** обязательный норматив для S4. Одного этого числа недостаточно для оценки динамического переворота. Распределение отсека/балласта, тензор, перемещение и ширина опоры под нагрузкой, подвеска, сцепление и внешний импульс имеют самостоятельное значение.

Дополнительная локализация: при том же двухсекундном повороте максимум модуля суммарного внутреннего момента только от реакций функции подвески вдоль продольной оси = 1072 Н·м, среднеквадратичное 356 Н·м. Измерен по изменению сил на действительных массах до/после каждого вызова `w.hardware.suspension`: для каждой опоры произведение `(anchor − hub) × ΔF_anchor`, сумма четырёх колёс, проекция на текущую ось вперёд. [R8, реакция нижних рычагов][r8-susp]. Три нижних рычага прикладывали силы вдоль локальных проекций, не обязательно вдоль линии между массами; противоположные по величине силы могут образовать лишнюю пару. Это не момент всех сил на автомобиле и не доказательство, что весь переворот вызвала только эта ветвь.

## Архитектурная карта

| Подсистема | Первичный референс BeamNG | Что действительно есть в S4 R8; что нельзя приравнивать |
|---|---|---|
| Авторинг и координаты | [Практическое построение каркаса и креплений][b-tutorial], [refNodes][b-ref], [системы координат][b-coord] | Свой процедурный седан, метры/кг; X вправо/Y вверх/−Z вперёд. Действующие подвесочные опоры стоят на поперечных станциях. Не совместим с JBeam и не использует расположение осей BeamNG; ref-рамка — датчик, не жёсткая масса или двигатель движения. [Исходник][r8-truss]. |
| Вес, материал и частота | [Узлы][b-nodes], [балки][b-beams], [основы JBeam][b-intro], [техническая статья][b-paper] | 462 массы, 1429 собственных структурных связей плюс 320 отдельных связей в шинах; явный материальный шаг 960 Гц и управляющий 120 Гц. Каждый упруго-пластический стержень меняет длину покоя и может порваться; реализованы двусторонние силы, крепления и локальные сгибы. Коэффициенты целых сечений ограничиваются шагом/массами, а не являются табличной сталью или параметрами JBeam; BeamNG указывает 2000 Гц для физического ядра. [Стержни и пластика][r8-el], [кондиционирование][r8-cond], [часы][r8-clock]. |
| Несущий кузов и крепёж | [JBeam: почему требуется раскреплять коробки][b-intro], [торсионные элементы][b-torsion], [пример опор и моторного отсека][b-tutorial] | Отдельные лонжероны, тоннель, поперечины, пороги и стойки. Локальные крепления и отрывы панелей отличаются от сгиба силового сечения. «Добавить жёсткость всему» испортит зоны смятия. Модель — редкая сеть с эквивалентными сечениями, не листовой КЭ-анализ. [Конструкция][r8-body], [крепление к деформируемому материалу][r8-joints]. |
| Видимая модель и органы управления | [Flexbodies][b-flex], [разделение меша под реальные детали][b-mesh], [Props][b-prop] | У панелей собственные группы и привязка вершин к движущимся массам; колёса/петли/оторванные детали не рисуются из одного неизменного корня. Руль и стрелки — местные вращающиеся детали: их можно держать геометрически жёсткими, но крепить к СВОИМ опорам. В R8 большой блок торпеды был одним rigid render group; сиденья и остовы шли другими путями. [Привязка сеток][r8-skin], [интерьер][r8-inner], [панель][r8-eye]. |
| Камера водителя | [Внутренняя и внешние камеры][b-camera], [refnodes][b-ref] | Официальная внутренняя камера — узел с балками, настраивается реакция на ускорение; наружные камеры используют refnodes. Разные физические роли. В R8 кресло не было физическим первым лицом: глаза точно следовали панели. Нужна отдельная опора водителя и ограниченное инерционное движение с затуханием; отрицательный контроль — отсутствие микродрожи в покое. [Тракт вывода][r8-cam]. |
| Подвеска, крен и руление | [Стабилизаторы][b-torsion], [рейки и направляющие][b-rails], [hydros][b-hydro] | 4 подвижные ступицы, локальные опоры, телескопическая пружина/демпфер, упоры, управляемое осевое звено и противоположные реакции стабилизатора. Ackermann задаёт цель схода подвижным ступицам, не угловую скорость всего кузова. Это эквивалентная кинематика, не полный механизм из шарниров, тяг и направляющих JBeam: R8 силовые проекции создавали описанный выше момент. [Проставка/геометрия][r8-susp], [руль и стабилизатор][r8-arb], [момент на опорах][r8-upright]. |
| Шины, грунт и тяга | [Pressure Wheels][b-wheels], [Ground Models][b-ground] | 32 движущихся точки протектора на колесо, по две полосы, связанный каркас, газовый объём, скольжение и потеря давления. Контакт выбирает поверхность под каждой пробой каждого колеса, не по центру машины; комбинированная продольная/поперечная реакция ограничена одной эллиптической границей. Давление/геометрия и сдвиг пятна — приближения, а не полный колёсный генератор BeamNG, измеренные характеристики шин, грязь или аквапланирование. [Кольца][r8-wheel-m], [пятно и нагрузки][r8-patch], [четыре покрытия][r8-surfaces]. |
| Коллизии и смятие | [Треугольники][b-tri], [узлы и группы самоколлизий][b-nodes], [пределы балок][b-beams] | Собственные материальные поверхности для inter-car, контакты точка–грань и рёбра с раздачей импульса, отключение порванных граней; контакты между разными частями с локальными исключениями, форма для столкновений грубее видимой. Частные результаты R8, в т.ч. остаточные пересечения, не доказывают идеального непроникновения. Грунт/препятствия и шины пользуются разными узкими фазами. [Свои детали][r8-self], [межмашинные поверхности][r8-fleet], [контакт рёбер][r8-edge], [независимая матрица R8][r8-qa]. |
| Двигатель, тормоза и трансмиссия | [Система управления][b-control], [аппаратная модель и передача момента][b-paper], [колёсный противомомент][b-wheels] | Собственные карты моторов, динамика оборотов, сцепление, один автомат, передача момента по выбранному FWD/RWD/AWD, механическая реакция на ступице, локальные повреждения полуосей, тормозов, охлаждения. Не модульная библиотека КПП и дифференциалов BeamNG. Пресеты мотора в R8 меняют характеристику и инерцию вращения, но не раскладку массы блока. [Силовой тракт][r8-drive], [измерение повреждений][r8-power], [пресеты][r8-garage]. |
| Стёкла, освещение, аэродинамика и звук | [Группы повреждения][b-beams], [props и фары][b-prop], [аэродинамика треугольников][b-tri] | Своя модель ламинированного/закалённого стекла с дискретными стадиями, у ламп отдельные крепления и каналы. Местное повреждение влияет на вид/свет. Звук синтезируется из телеметрии; нет полной проводки. Аэродинамика — суммарное сопротивление седана на четырёх креплениях, **не** на деформируемых треугольниках, без полноценного подъёма/момента воздуха. [Стекло][r8-glass], [фары][r8-light], [воздух][r8-rack], [звук][r8-audio]. |
| Игровой интерфейс, парк и производительность | [Наблюдаемые диагностические приборы BeamNG][b-debug]; сходство возможностей не является показателем точности физики | Реальные игроковые пути: ПК/сенсор, свободная камера, спавн/переключение до четырёх машин, выбор привода/шин/двигателя, виджеты/свет/окружение. Рендер интерполирует прошлый и текущий 120-Гц тик, но не определяет состояние физики. При тяжёлом кадре могут быть отброшены целые тики; эмуляция touch не измеряет FPS телефона. Проверять нужно через вид из салона после реального ввода и контакта, не только через счётчики или станок. [Ввод и шаг][r8-loop], [вывод][r8-pres], [парк][r8-fm], [бюджет][r8-clock]. |

## Как повторить независимый поворот

Из каталога игры, Node.js, без подключения WebGL, модификаций машины и записи файлов. Первая секунда без газа, начиная с тика 120 — 100% газа до 55 км/ч. Здесь задача изолирована от уклона, стен, другой машины и перехода на влажную полосу. Это проверка того же материального решателя, а **не** замена игровому браузерному заезду. Значение `steer` — безразмерная команда, не угол колеса. По ней работает штатная передаточная функция.

```js
import {createVehicle} from './src/vehicle.js';
import {SURFACES} from './src/surfaces.js';
const world = {height:()=>0, normal:()=>({x:0,y:1,z:0}), surface:()=>SURFACES.dry};
const car = createVehicle({world, x:0, z:0});
const kmh = () => Math.hypot(car.pose().velocity.x,car.pose().velocity.z)*3.6;
for (let i=0; i<2400 && kmh()<55; i++)
  car.step(1/120,i<120?{}:{throttle:1});
for (let i=1;i<=480;i++) {
  car.step(1/120,{throttle:.30,steer:.65});
  const p=car.pose(), roll=Math.atan2(p.right.y,p.up.y)*180/Math.PI;
  if (i%30===0) console.log(i/120,kmh(),roll,car.gear.wheels.filter(w=>w.roadLoad>30).length);
}
```

## Границы заключения

Сравнение выполнено по документированным принципам и исходникам S4. Это не замер конкретного автомобиля в запущенной коммерческой игре, не установленная эквивалентность материалов, не научная валидация всех аварий. Наличие узлов и балок само по себе этого не обеспечивает. Для выпуска нужны положительные результаты по конкретным претензиям и контроль, что улучшения не получены отключением сцепления, запретом переворота, заморозкой салона или уничтожением мягких зон.

[b-tutorial]: https://documentation.beamng.com/modding/vehicle/tutorials/basic_car_tutorial/
[b-ref]: https://documentation.beamng.com/modding/vehicle/sections/refnodes/
[b-coord]: https://documentation.beamng.com/modding/vehicle/coordinate_systems/
[b-intro]: https://documentation.beamng.com/modding/vehicle/intro_jbeam/
[b-nodes]: https://documentation.beamng.com/modding/vehicle/sections/nodes/
[b-beams]: https://documentation.beamng.com/modding/vehicle/sections/beams/
[b-camera]: https://documentation.beamng.com/modding/vehicle/sections/camera/
[b-flex]: https://documentation.beamng.com/modding/vehicle/sections/flexbodies/
[b-mesh]: https://documentation.beamng.com/modding/vehicle/vehicle-art/final-mesh-splitting/
[b-prop]: https://www.documentation.beamng.com/modding/vehicle/sections/props/
[b-tri]: https://documentation.beamng.com/modding/vehicle/sections/triangles/
[b-wheels]: https://documentation.beamng.com/modding/vehicle/sections/wheels/
[b-ground]: https://documentation.beamng.com/modding/levels/level_formats/groundmodels/
[b-torsion]: https://documentation.beamng.com/modding/vehicle/sections/torsionbars/
[b-hydro]: https://www.documentation.beamng.com/modding/vehicle/sections/hydros/
[b-rails]: https://www.documentation.beamng.com/modding/vehicle/sections/rails/
[b-paper]: https://beamng.tech/blog/2021-06-21-beamng-tech-whitepaper/bng_technical_paper.pdf
[b-control]: https://documentation.beamng.com/modding/vehicle/vehicle_system/controller/main/vehiclecontroller/
[b-debug]: https://documentation.beamng.com/modding/vehicle/intro_jbeam/debugtools/
[r8-eye]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/cockpit.js#L157-L171
[r8-cam]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/main.js#L141-L164
[r8-truss]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure.js#L155-L182
[r8-body]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure-r5.js#L23-L161
[r8-pose]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure.js#L587-L611
[r8-rack]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/running-gear.js#L403-L426
[r8-mass]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure.js#L553-L592
[r8-wheel-m]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/running-gear.js#L12-L96
[r8-tensor]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/mass-properties.js#L12-L27
[r8-susp]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/drive-mechanics.js#L12-L89
[r8-arb]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/running-gear.js#L121-L137
[r8-el]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure.js#L680-L737
[r8-cond]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure.js#L126-L152
[r8-clock]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/fixed-clock.js#L1-L54
[r8-joints]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/structure.js#L184-L249
[r8-skin]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/sedan.js#L579-L788
[r8-inner]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/sedan.js#L241-L344
[r8-upright]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/upright.js#L10-L54
[r8-patch]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/running-gear.js#L195-L286
[r8-surfaces]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/surfaces.js#L1-L20
[r8-self]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/part-contacts.js#L68-L158
[r8-fleet]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/fleet-contacts.js#L26-L60
[r8-edge]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/r8-edge-contact.js#L1-L62
[r8-qa]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/docs/R8-QA.md
[r8-drive]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/running-gear.js#L359-L402
[r8-power]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/drive-mechanics.js#L108-L146
[r8-garage]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/garage-spec.js#L26-L48
[r8-glass]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/glass.js#L111-L185
[r8-light]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/lighting.js#L11-L55
[r8-audio]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/sound.js#L15-L56
[r8-loop]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/main.js#L185-L221
[r8-pres]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/presentation.js#L32-L59
[r8-fm]: https://github.com/228xxx666-ai/test-dot/blob/57d414f40a32a49b2fbc7089362a8bd03e0fdc4a/s4-proving-ground/src/fleet.js#L117-L224

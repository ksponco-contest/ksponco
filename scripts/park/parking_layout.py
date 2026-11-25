"""Olympic Park surface parking, aligned from north-up map views.

The coordinates below are map pixels, not texture UVs. Each polyline follows the
middle of a parking row. Its width is the full parking depth on the reference.
"""
import math
import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union


# Paved boundaries. Gaps between separate aprons preserve the planted islands.
APRONS = [
    # Arts venues: tapered western end and two banks of long rows.
    [(223,892),(261,841),(374,736),(464,681),(566,656),(607,884),(529,916),(446,969),(419,1005)],
    [(571,658),(843,612),(871,611),(918,792),(881,829),(624,885)],
    # Art Hall east and south entrances.
    [(695,264),(846,239),(951,246),(956,302),(897,316),(866,376),(722,403)],
    [(526,405),(714,374),(732,479),(550,522)],
    [(666,187),(729,177),(761,260),(687,278)],
    # Handball arena crescent.
    [(847,211),(936,213),(992,184),(1032,148),(1053,168),(1103,100),(1135,110),
     (1220,152),(1229,177),(1160,269),(1090,335),(1001,390),(979,336),(970,278),(847,256)],
    # Olympic Hall and indoor tennis approaches.
    [(992,565),(1166,409),(1258,492),(1240,538),(1145,684),(1105,694)],
    [(1175,376),(1224,285),(1370,351),(1313,466),(1261,469)],
    [(1437,464),(1498,348),(1632,416),(1573,547)],
    # Convention centre inner forecourt.
    [(715,1110),(741,1072),(781,1048),(832,1044),(881,1058),(918,1099),
     (921,1155),(892,1219),(840,1234),(736,1187)],
]

# Width and points in the reference image. Single-depth and double-depth rows
# are separate so the drive aisles remain clear, including on the curved banks.
ROWS = [
    # Arts venues / west tip.
    (16,[(248,889),(407,975)]),(26,[(268,868),(379,765)]),
    (27,[(312,895),(392,819)]),(26,[(356,919),(400,877)]),(15,[(397,940),(416,924)]),
    (29,[(409,733),(457,939)]),(29,[(456,713),(503,917)]),(29,[(503,693),(550,896)]),
    (15,[(558,741),(584,869)]),(15,[(614,732),(643,857)]),
    (16,[(634,664),(677,858)]),(30,[(677,653),(719,853)]),
    (30,[(727,644),(767,842)]),(30,[(774,633),(816,832)]),
    (30,[(821,627),(859,821)]),(14,[(862,627),(896,780)]),
    # Art Hall.
    (28,[(724,282),(746,371)]),(29,[(769,270),(792,358)]),
    (29,[(816,259),(840,362)]),(28,[(864,259),(878,305)]),(28,[(914,261),(922,294)]),
    (14,[(535,422),(632,408)]),(15,[(671,399),(706,391)]),
    (28,[(555,462),(704,437)]),(12,[(561,499),(705,475)]),
    (14,[(525,459),(535,512)]),(13,[(698,258),(727,251)]),
    # Radial parking beside the handball arena. Changes of direction follow its rim.
    (16,[(854,227),(894,232),(936,233)]),
    (16,[(980,222),(1007,207),(1031,187),(1045,168)]),
    (16,[(1002,247),(1030,230),(1059,203),(1088,167),(1115,124)]),
    (27,[(1020,294),(1053,275),(1086,246),(1112,215),(1136,181),(1156,147)]),
    (16,[(1019,340),(1056,320),(1094,293),(1127,260),(1157,224),(1199,166)]),
    # Olympic Hall: staggered diagonal banks.
    (14,[(1013,571),(1045,610)]),(26,[(1040,549),(1134,656)]),
    (28,[(1081,511),(1168,609)]),(29,[(1119,473),(1194,560)]),
    (26,[(1164,434),(1230,509)]),(13,[(1057,665),(1079,644)]),
    (14,[(1237,612),(1274,541)]),
    # Three-sided northern court and adjacent lot.
    (15,[(1195,375),(1230,306)]),(15,[(1246,303),(1341,351)]),
    (14,[(1344,365),(1305,445)]),(25,[(1237,343),(1308,380)]),
    (25,[(1222,386),(1290,419)]),(12,[(1295,512),(1416,473)]),
    (14,[(1502,362),(1552,387)]),(25,[(1485,399),(1540,427)]),
    (25,[(1467,443),(1515,467)]),(14,[(1574,402),(1618,424)]),
    (24,[(1555,435),(1599,457)]),(14,[(1521,507),(1563,529)]),
    (12,[(1447,475),(1495,501)]),
    # Short perimeter banks of the centre court.
    (12,[(1565,696),(1580,671)]),(12,[(1534,759),(1557,711)]),
    (12,[(1514,794),(1526,771)]),(12,[(1472,816),(1494,806)]),
    (12,[(1392,843),(1417,856)]),
    # Curved inner bank and two straight banks at the convention centre.
    (14,[(733,1109),(743,1086),(763,1070),(790,1061),(821,1062),(848,1070),(868,1087),(884,1110),(895,1143)]),
    (13,[(893,1157),(887,1187)]),(27,[(763,1114),(864,1165)]),
    (26,[(752,1158),(845,1205)]),(11,[(922,910),(947,923)]),
]


# Separate north-up Naver views, each registered to local landmarks. Widths
# below are parking depths in metres (east-map ROWS above use pixels).
# A row can open on both sides, or on one side away from its back line.
def parking_layout(buildings):
    centers = {b["id"]: b["center"] for b in buildings}
    def register(controls):
        pixels = [[x, y, 1] for _, (x, y) in controls]
        return np.linalg.lstsq(pixels, [centers[k] for k, _ in controls], rcond=None)[0]

    east = register([
        ("osm_relation_9229376",(177,208)), ("venue_art",(593,263)),
        ("venue_handball",(906,66)), ("venue_hall",(1204,885)),
        ("osm_relation_8679966",(1412,664)),
    ])
    width_scale = math.sqrt(abs(np.linalg.det(east[:2])))
    def east_point(p):
        return tuple([*p, 1] @ east)

    # All the other screenshots are north-up at constant scale. Use two
    # building centres (or two station exits) for scale and translation.
    def frame(first, second, a, b):
        scale = math.dist(first, second) / math.dist(a, b)
        return lambda p: tuple((first[i] + second[i] + scale * (2*p[i]-a[i]-b[i])) / 2 for i in (0,1))

    pool = centers["osm_way_75956856"]
    dome = centers["venue_kspodome"]
    north = frame(pool, centers["osm_way_76425872"], (770,558), (496,432))
    kspo = frame(dome, pool, (619,364), (530,92))
    west = frame(centers["osm_way_75542627"], centers["osm_way_75542630"], (731,238), (919,411))
    # The same western landmarks are visible in the overlapping north/south views.
    parktel = lambda p: west((p[0]+9,p[1]-771))
    soma = lambda p: west((p[0]+391,p[1]+277))

    aprons = []
    marks = []
    row_areas = []
    def apron(project, pixels):
        aprons.append(Polygon([project(p) for p in pixels]))

    def drive(project, width, pixels):
        path = LineString([project(p) for p in pixels])
        aprons.append(path.buffer(width/2, join_style="round"))

    def row(project, width, pixels, double=False):
        center = LineString([project(p) for p in pixels])
        half = width / 2
        row_areas.append(center.buffer(half, cap_style="flat"))
        # Shared back stripe and individual separators. Keep mouths open to
        # the aisle, and never emit a filled stall mesh.
        marks.append(center if double else center.offset_curve(half))
        count = max(1, round(center.length / 2.55))
        for i in range(count + 1):
            d = center.length * i / count
            p = center.interpolate(d)
            a = center.interpolate(max(0,d-.1))
            b = center.interpolate(min(center.length,d+.1))
            dx, dz = b.x-a.x, b.y-a.y
            length = math.hypot(dx,dz)
            nx, nz = -dz*half/length, dx*half/length
            marks.append(LineString([(p.x-nx,p.y-nz),(p.x+nx,p.y+nz)]))

    for pixels in APRONS:
        apron(east_point, pixels)
    for width, pixels in ROWS:
        row(east_point, width * width_scale, pixels, width >= 24)

    # Entry aisles tie the traced aprons together around the planted islands.
    for pixels in [
        [(218,879),(403,986),(449,967),(496,932),(576,900),(885,834)],
        [(534,686),(571,665),(606,656),(851,611),(890,601)],
        [(878,833),(1002,792),(1060,748),(1116,690),(1165,630),(1249,500),(1300,475),(1438,469)],
        [(975,552),(1001,553),(1158,404),(1188,380),(1223,310)],
        [(1164,409),(1226,466),(1261,480),(1300,475)],
        [(1440,466),(1568,534),(1594,630),(1587,679),(1530,805),(1509,830),(1432,859),(1392,845)],
        [(705,394),(721,390),(850,368),(885,309),(950,304),(988,293)],
        [(536,507),(544,478),(709,450),(718,393)],
    ]:
        drive(east_point, 5.8, pixels)

    # North gate, swimming pool and KSPO DOME. The curved banks follow
    # the outside of the arena with a continuous aisle between parking rows.
    apron(north,[(715,427),(769,323),(793,325),(807,352),(785,397),(830,438),(823,478),(752,452)])
    for pixels in [[(731,421),(779,328)],[(754,408),(793,355)],[(757,417),(813,450)],
                   [(745,440),(815,469)],[(817,474),(844,501),(860,528),(873,574)],
                   [(861,595),(862,617),(870,639),(886,657)]]:
        row(north,4.9,pixels)
    drive(north,6.2,[(775,322),(733,412),(741,433),(818,465),(844,490),(866,525),
                      (880,570),(869,597),(871,622),(887,650)])
    apron(kspo,[(717,270),(737,264),(755,301),(769,348),(769,402),(752,480),
                (735,481),(707,455),(733,390),(737,345),(731,311)])
    for pixels in [[(720,279),(736,311),(744,346),(744,376)],
                   [(733,273),(749,308),(759,349),(761,379)],
                   [(740,389),(711,451)],[(758,395),(730,460)],[(756,431),(746,476)]]:
        row(kspo,4.9,pixels)

    # Peace Plaza south (P8). Three separate access aisles wrap the green
    # islands and the plaza buildings. P9 is the long bank north of the gate.
    for pixels in [[(713,467),(745,459),(810,659),(875,631),(887,589),(853,484),
                    (875,477),(909,596),(890,650),(812,682),(821,705),(796,712)],
                   [(867,459),(885,452),(927,579),(1017,544),(1031,564),(915,603)],
                   [(867,724),(903,629),(923,632),(879,739)],
                   [(564,71),(582,37),(660,68),(699,187),(686,207),(644,219),
                    (671,264),(633,279)]]:
        apron(west,pixels)
    for pixels in [[(718,474),(800,706)],[(739,475),(799,635)],[(761,538),(792,632)],
                   [(807,672),(861,653),(880,635),(898,599),(882,549)],
                   [(861,490),(876,536)],[(876,453),(920,590),(1022,553)],
                   [(868,730),(907,638)],[(575,81),(639,271)],[(596,41),(661,72)],
                   [(649,234),(659,263)]]:
        row(west,4.8,pixels)
    for pixels in [[(603,80),(646,202)],[(643,87),(684,193)]]:
        row(west,9.5,pixels,True)

    # Only exposed parking at the Olympic building / Parktel complex.
    for pixels in [[(692,454),(780,260),(811,269),(819,284),(746,453)],
                   [(820,333),(849,332),(887,429),(875,452)],
                   [(890,378),(925,365),(955,381),(941,423),(907,411)]]:
        apron(parktel,pixels)
    for pixels in [[(702,445),(784,274)],[(730,442),(803,279)],[(839,346),(872,435)],
                   [(916,382),(943,394)],[(910,399),(935,410)]]:
        row(parktel,4.8,pixels)
    drive(parktel,6,[(700,448),(714,451),(740,447),(799,304),(825,313),(844,345),
                      (861,376),(895,393),(925,391)])

    apron(soma,[(876,550),(957,577),(917,684),(837,650)])
    for pixels in [[(872,567),(852,629)],[(891,569),(865,632)],[(939,600),(915,674)],
                   [(890,548),(936,564)]]:
        row(soma,4.7,pixels)
    row(soma,9.2,[(923,580),(896,647)],True)

    # The east approach is one paved boulevard. OSM supplies its two
    # carriageway centre lines, which leave a false grass median if each is
    # buffered separately. Trace the intervening pavement and the two verges.
    boulevard = Polygon([east_point(p) for p in [
        (41,965),(135,773),(229,667),(320,599),(436,551),(552,520),(711,487),
        (812,470),(909,427),(1014,374),(1104,294),(1183,193),(1256,60),
        (1310,-52),(1385,-46),(1319,107),(1236,231),(1146,357),(1055,443),
        (977,494),(819,558),(596,601),(468,627),(378,659),(290,711),
        (205,795),(109,974),(76,1009)]])
    labels = {code: east_point(pixel) for code,pixel in {
        "P1A":(475,809), "P1B":(749,746), "P2":(1093,585),
        "P6":(1090,245), "P7":(774,300), "P11":(1573,447),
    }.items()}
    labels.update(P4=north((795,420)), P5=kspo((733,443)), P8=west((804,651)),
                  P9=west((636,164)), P10=parktel((758,366)), south3=soma((907,615)))
    # Small-radius closing joins adjacent row/aisle seams without swallowing
    # islands. Detached banks have room for an access lane beside the stalls.
    pavement = unary_union(aprons + [a.buffer(2.8) for a in row_areas]).buffer(1.5).buffer(-1.5)
    buildings_area = unary_union([Polygon(b["footprint"][0],b["footprint"][1:]) for b in buildings])
    pavement = pavement.difference(buildings_area)
    paint = unary_union(marks).buffer(.10, cap_style="flat").intersection(pavement)
    return pavement, paint, boulevard, labels

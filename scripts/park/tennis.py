"""Register the supplied 1522×1418 overhead detail to the stadium's OSM corners."""
from math import cos, sin, radians
import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union


def tennis_layout(footprint):
    anchors = [(569,601),(577,650),(786,758),(838,745),(932,557),(916,513),(712,401),(660,417)]
    matrix = np.linalg.lstsq([[x,y,1] for x,y in anchors], footprint[0][:-1], rcond=None)[0]

    def xy(x,y):
        return tuple(np.array([x,y,1]) @ matrix)

    def polygon(points):
        return Polygon([xy(*p) for p in points])

    # Northern corner by the sports courts, eastern fence, indoor hall and the western access road.
    sector = polygon([(342,472),(513,139),(1080,240),(1308,400),(844,1210),(556,1070),
                      (665,857),(606,776),(540,705),(403,629)])
    grounds, blue, stripes = [], [], []
    angle = radians(27)
    for cx,cy in [(750,573),(1049,369),(1016,440),(1157,465),(1117,535),(1080,611),
                  (1045,684),(988,812),(922,902),(890,975),(848,1064),(812,1130),
                  (762,900),(709,988),(674,1054)]:
        x,z = xy(cx,cy)

        def rect(length,width):
            return Polygon([(x+u*cos(angle)-v*sin(angle),z+u*sin(angle)+v*cos(angle))
                            for u,v in [(-length/2,-width/2),(length/2,-width/2),
                                        (length/2,width/2),(-length/2,width/2)]])
        grounds.append(rect(36.6,18.3))
        blue.append(rect(23.77,10.97))
        stripes.extend([rect(23.77,10.97).boundary,rect(23.77,8.23).boundary,
                        rect(12.8,8.23).boundary,
                        LineString([(x-6.4*cos(angle),z-6.4*sin(angle)),(x+6.4*cos(angle),z+6.4*sin(angle))])])
    # The wider satellite view also covers the two arts-venue parking lots
    # and the annexes at the south and west approaches. Fit this image separately.
    wide_pixels = [(1241,531),(1067,719),(1187,990),(568,210),(830,60)]
    wide_metres = [(81.4,420.7),(10.5,497.3),(59.9,621.9),(-213.4,276.5),(-94.4,208.5)]
    wide = np.linalg.lstsq([[x,y,1] for x,y in wide_pixels], wide_metres, rcond=None)[0]

    def wide_polygon(points):
        return Polygon([np.array([x,y,1]) @ wide for x,y in points])

    annexes = [
        ("jisaem","지샘터",wide_polygon([(301,394),(475,363),(485,418),(312,449)])),
        ("muse_live","올림픽홀 뮤즈라이브",wide_polygon([(962,761),(993,751),(1042,794),(1064,804),(1052,836),(1000,847),(965,822)])),
        ("arirang","아리랑 뮤즈스튜디오",wide_polygon([(885,987),(987,1027),(965,1080),(861,1039)])),
    ]
    basketball = polygon([(737,169),(810,201),(781,260),(714,230)])
    half_court = polygon([(701,246),(757,273),(738,314),(685,288)])
    for pad in [basketball, half_court]:
        grounds.append(pad)
        stripes.append(pad.buffer(-1).boundary)
    court_block = unary_union(grounds).buffer(1.1)
    apron = Polygon(footprint[0]).buffer(11,join_style="round")
    walkway = apron.difference(Polygon(footprint[0]))
    for pad in grounds:
        walkway = walkway.union(pad.buffer(1.65).difference(pad))
    return sector.union(court_block), {
        "court":unary_union(grounds), "playingSurface":unary_union(blue),
        "paint":unary_union(stripes).buffer(.095),
        "plaza":walkway,
    }, annexes
